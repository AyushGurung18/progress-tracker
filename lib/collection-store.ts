import { randomUUID } from "node:crypto";
import { database } from "./database";
import { boardKey, collectionSources, curatedSources, internationalBoards, ncrBoards } from "./collection-sources";
import type { BoardSource } from "./collection-sources";
import { collectBoard } from "./collection-fetch";
import { indiaEligibility, indiaLocation, ncrLocation, remoteLocation, technicalTitle } from "./ncr-search";
import type { CollectedJob } from "./collection-fetch";

type Task = BoardSource & { id: string; run_id: string; lease_id: string };

const boards = [...new Map([
  ...collectionSources, ...ncrBoards, ...internationalBoards,
  ...curatedSources.map((row): BoardSource => ({ provider: "curated", company: row.company, slug: row.slug })),
].map(source => [boardKey(source), { ...source, id: boardKey(source) }])).values()];

export async function getActiveRun() {
  const sql = database();
  const [existing] = await sql`SELECT id FROM shortlist.collection_runs WHERE finished_at IS NULL`;
  return existing?.id as string | undefined;
}

export async function queueCollection(curatedOnly = false, ncrOnly = false, expandedOnly = false) {
  const regionalIds = ncrBoards.map(boardKey);
  const expandedIds = internationalBoards.map(boardKey);
  const selected = curatedOnly ? boards.filter(board => board.provider === "curated")
    : ncrOnly ? boards.filter(board => regionalIds.includes(board.id))
      : expandedOnly ? boards.filter(board => board.provider === "curated" || expandedIds.includes(board.id)) : boards;
  const sql = database();
  const id = randomUUID();
  const [, inserted] = await sql.transaction([
    sql`INSERT INTO shortlist.collection_runs (id) VALUES (${id}::uuid) ON CONFLICT DO NOTHING`,
    sql`INSERT INTO shortlist.collection_boards (id, provider, slug, company)
      SELECT id, provider, slug, company
      FROM jsonb_to_recordset(${JSON.stringify(selected)}::jsonb) AS b(id text,provider text,slug text,company text)
      WHERE EXISTS (SELECT 1 FROM shortlist.collection_runs WHERE id = ${id}::uuid)
      ON CONFLICT (id) DO UPDATE SET company = excluded.company RETURNING shortlist.collection_boards.id`,
    sql`INSERT INTO shortlist.collection_tasks (run_id, board_id)
      SELECT ${id}::uuid, b.id FROM shortlist.collection_boards b
      WHERE b.enabled AND b.provider NOT IN ('employer','openapply','stapply') AND (${!curatedOnly} OR b.provider='curated')
        AND (${!ncrOnly} OR b.provider='smartrecruiters' OR b.id=ANY(${regionalIds}::text[]))
        AND (${!expandedOnly} OR b.provider='curated' OR b.id=ANY(${expandedIds}::text[]))
        AND EXISTS (SELECT 1 FROM shortlist.collection_runs WHERE id = ${id}::uuid)`,
  ]);
  return inserted.length ? id : await getActiveRun();
}

async function claim(run: string, limit: number) {
  const sql = database();
  const lease = randomUUID();
  return await sql`
    WITH ready AS (
      SELECT run_id, board_id FROM shortlist.collection_tasks
      WHERE run_id = ${run}::uuid AND (stage = 'queued' OR (stage IN ('fetching','saving') AND lease_until < now()))
      ORDER BY board_id FOR UPDATE SKIP LOCKED LIMIT ${limit}
    ), claimed AS (
      UPDATE shortlist.collection_tasks t SET stage='fetching', lease_id=${lease}::uuid,
        lease_until=now()+interval '5 minutes', detail='', updated_at=now()
      FROM ready WHERE t.run_id=ready.run_id AND t.board_id=ready.board_id
      RETURNING t.run_id, t.board_id, t.lease_id
    )
    SELECT c.run_id, c.lease_id, b.* FROM claimed c JOIN shortlist.collection_boards b ON b.id=c.board_id
  ` as Task[];
}

async function finishBoard(task: Task, jobs: CollectedJob[], complete = true, detail = "") {
  const sql = database();
  const started = await sql`UPDATE shortlist.collection_tasks SET stage='saving', updated_at=now()
    WHERE run_id=${task.run_id}::uuid AND board_id=${task.id} AND lease_id=${task.lease_id}::uuid RETURNING board_id`;
  if (!started.length) return;
  const matched = jobs.filter(job => job.matched).length;
  const emails = jobs.filter(job => job.email).length;
  await sql.transaction([
    sql`INSERT INTO shortlist.collection_jobs
        (id, board_id, company, title, location, url, source_date, date_label, source_run, sort_at, matched, email, market, remote_status, visa_sponsorship)
      SELECT j.id, ${task.id}, j.company, j.title, j.location, j.url, j.source_date, j.date_label,
        ${task.run_id}::uuid, COALESCE(j.source_date,now()), j.matched, j.email, j.market, j.remote_status, j.visa_sponsorship
      FROM jsonb_to_recordset(${JSON.stringify([...jobs].sort((a,b) => a.id.localeCompare(b.id)))}::jsonb) AS j
        (id text,company text,title text,location text,url text,source_date timestamptz,date_label text,matched boolean,email text,
          market text,remote_status text,visa_sponsorship boolean)
      WHERE EXISTS (SELECT 1 FROM shortlist.collection_tasks WHERE run_id=${task.run_id}::uuid AND board_id=${task.id}
        AND lease_id=${task.lease_id}::uuid)
      ON CONFLICT (id) DO UPDATE SET company=excluded.company, title=excluded.title, location=excluded.location,
        source_date=excluded.source_date, date_label=excluded.date_label, source_run=excluded.source_run,
        sort_at=COALESCE(excluded.source_date,shortlist.collection_jobs.first_seen), open=true, matched=excluded.matched,
        market=excluded.market, remote_status=excluded.remote_status, visa_sponsorship=excluded.visa_sponsorship,
        email=CASE WHEN excluded.email <> '' OR shortlist.collection_jobs.board_id=excluded.board_id
          THEN excluded.email ELSE shortlist.collection_jobs.email END`,
    sql`UPDATE shortlist.collection_jobs SET open=false
      WHERE ${complete} AND board_id=${task.id} AND source_run<>${task.run_id}::uuid AND open
        AND EXISTS (SELECT 1 FROM shortlist.collection_tasks WHERE run_id=${task.run_id}::uuid AND board_id=${task.id}
          AND lease_id=${task.lease_id}::uuid)`,
    sql`UPDATE shortlist.collection_tasks SET stage='done', listed=${jobs.length}, matched=${matched}, with_email=${emails}, detail=${detail},
      updated_at=now(), lease_id=NULL, lease_until=NULL
      WHERE run_id=${task.run_id}::uuid AND board_id=${task.id} AND lease_id=${task.lease_id}::uuid`,
  ]);
}

async function executeTask(task: Task) {
  try {
    const scan = await collectBoard(task);
    await finishBoard(task, scan.jobs, scan.complete, scan.detail);
  } catch (error) {
    const code = error instanceof Error && /^(Board returned HTTP|Board response|Board did not|No valid|Published address|The vacancy)/.test(error.message)
      ? error.message : "Fetch or save did not finish";
    const sql = database();
    await sql`WITH failed AS (
      UPDATE shortlist.collection_tasks SET stage='failed', detail=${code}, updated_at=now(), lease_id=NULL, lease_until=NULL
      WHERE run_id=${task.run_id}::uuid AND board_id=${task.id} AND lease_id=${task.lease_id}::uuid RETURNING board_id
    ) UPDATE shortlist.collection_boards b SET enabled=false FROM failed f WHERE b.id=f.board_id AND b.provider IN ('greenhouse','ashby','lever') AND ${code}='Board returned HTTP 404'`;
  }
}

export async function advanceCollection(expectedRun?: string) {
  const run = await getActiveRun();
  if (!run || (expectedRun && run !== expectedRun)) return { active: false, processed: 0 };
  const tasks = await claim(run, 5);
  const regional = tasks.filter(task => task.provider === "smartrecruiters");
  const other = tasks.filter(task => task.provider !== "smartrecruiters");
  await Promise.allSettled([
    ...other.map(executeTask),
    (async () => {
      for (const task of regional) await executeTask(task);
    })(),
  ]);
  const sql = database();
  const [finished] = await sql`UPDATE shortlist.collection_runs SET finished_at=now()
    WHERE id=${run}::uuid AND finished_at IS NULL AND NOT EXISTS (
      SELECT 1 FROM shortlist.collection_tasks WHERE run_id=${run}::uuid AND stage IN ('queued','fetching','saving')
    ) RETURNING id`;
  return { active: !finished, processed: tasks.length };
}

export async function collectionStatus(runId?: string) {
  const sql = database();
  const [runs, totals] = await sql.transaction([
    sql`SELECT r.id, r.created_at, r.finished_at, COALESCE(max(t.updated_at), r.created_at) AS last_progress_at, count(t.board_id)::int AS total,
      (count(*) FILTER (WHERE t.stage='queued'))::int AS queued,
      (count(*) FILTER (WHERE t.stage='fetching'))::int AS fetching,
      (count(*) FILTER (WHERE t.stage='saving'))::int AS saving,
      (count(*) FILTER (WHERE t.stage='done'))::int AS done,
      (count(*) FILTER (WHERE t.stage='failed'))::int AS failed
      FROM shortlist.collection_runs r LEFT JOIN shortlist.collection_tasks t ON r.id=t.run_id
      GROUP BY r.id ORDER BY r.created_at DESC LIMIT 5`,
    sql`SELECT count(*)::int AS vacancies, (count(*) FILTER (WHERE matched))::int AS matches,
      count(*) FILTER (WHERE date_label='Published' AND source_date BETWEEN now()-interval '30 days' AND now())::int AS published_30,
      (count(*) FILTER (WHERE email <> ''))::int AS with_email,
      (count(*) FILTER (WHERE matched AND email <> ''))::int AS matches_with_email,
      count(DISTINCT NULLIF(email,''))::int AS inboxes,
      count(*) FILTER (WHERE location ~* ${ncrLocation})::int AS ncr_open,
      count(*) FILTER (WHERE location ~* ${ncrLocation} AND date_label='Published'
        AND source_date BETWEEN now()-interval '30 days' AND now())::int AS ncr_published_30,
      count(*) FILTER (WHERE location ~* ${ncrLocation} AND title ~* ${technicalTitle} AND date_label='Published'
        AND source_date BETWEEN now()-interval '30 days' AND now())::int AS ncr_software_published_30,
      count(*) FILTER (WHERE market<>'abroad' AND (market='india' OR location ~* ${indiaLocation}))::int AS india_open,
      count(*) FILTER (WHERE remote_status='india' OR (remote_status='' AND location ~* ${remoteLocation}
        AND location ~* ${indiaEligibility} AND location !~* '(except|excluding|only outside)'))::int AS remote_india_open,
      count(*) FILTER (WHERE visa_sponsorship)::int AS sponsored_open
      FROM shortlist.collection_jobs WHERE open`,
  ]);
  const latest = runs.find(run => run.id === runId) ?? runs[0];
  const sources = latest ? await sql`SELECT b.company, b.provider, t.board_id, t.stage, t.listed, t.matched, t.with_email, t.detail, t.updated_at
    FROM shortlist.collection_tasks t JOIN shortlist.collection_boards b ON b.id=t.board_id
    WHERE t.run_id=${latest.id}::uuid ORDER BY b.company, t.board_id` : [];
  return { runs, totals: totals[0], sources };
}

const runtime = globalThis as typeof globalThis & { shortlistCollectionTimer?: ReturnType<typeof setInterval>; shortlistCollectionBusy?: boolean };
export function startLocalCollection() {
  if (!process.env.DATABASE_URL || runtime.shortlistCollectionTimer) return;
  runtime.shortlistCollectionTimer = setInterval(async () => {
    if (runtime.shortlistCollectionBusy) return;
    runtime.shortlistCollectionBusy = true;
    try { await advanceCollection(); } catch { console.error("Shortlist collection check did not finish."); }
    finally { runtime.shortlistCollectionBusy = false; }
  }, 12_000);
  runtime.shortlistCollectionTimer.unref();
}
