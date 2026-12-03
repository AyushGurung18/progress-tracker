import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { database } from "../lib/database";
import { collectionSources, ncrBoards } from "../lib/collection-sources";
import { indiaEligibility, indiaLocation, remoteLocation, technicalTitle } from "../lib/ncr-search";

type SnapshotRow = {
  id: string; source_slug: string; title: string; apply_url: string;
  location: string | null; remote: boolean; published: string; company?: string; country?: string;
};

const batchSize = 2000;
const maxRows = 200_000;
const snapshotSources = { openapply: "Open-Apply Jobs", stapply: "Stapply Jobs" } as const;
const companyNames = new Map([...collectionSources, ...ncrBoards].map(x => [x.slug.toLowerCase(), x.company]));
const indianPlace = new RegExp(indiaLocation.replace("[[:space:]]", "\\s"), "i");
const eligible = new RegExp(indiaEligibility.replace("[[:space:]]", "\\s"), "i");
const tech = new RegExp(technicalTitle, "i");
const remoteWord = new RegExp(remoteLocation, "i");

function listingUrl(input: string) {
  try {
    const url = new URL(input);
    if (url.protocol !== "https:" || url.username || url.password || url.port || url.href.length > 2048) return;
    url.hash = "";
    for (const key of [...url.searchParams.keys()]) {
      if (key.startsWith("utm_") || ["gh_src", "ref", "source"].includes(key)) url.searchParams.delete(key);
    }
    url.searchParams.sort();
    return url;
  } catch { return; }
}

function identity(url: URL) {
  const id = url.searchParams.get("gh_jid");
  if (id && /^\d+$/.test(id)) return "greenhouse:" + id;
  if (/(^|\.)greenhouse\.io$/.test(url.hostname)) {
    const greenhouse = url.pathname.match(/\/jobs\/(\d+)(?:\/apply)?\/?$/);
    if (greenhouse) return "greenhouse:" + greenhouse[1];
  }
  if (url.hostname === "jobs.smartrecruiters.com") {
    const smart = url.pathname.match(/\/([^/]+)\/(\d+)(?:[-/]|$)/);
    if (smart) return "smartrecruiters:" + smart[1].toLowerCase() + ":" + smart[2];
  }
  if (url.hostname === "jobs.lever.co" || url.hostname === "jobs.lever.co.eu" || url.hostname === "jobs.ashbyhq.com") {
    const ats = url.pathname.match(/\/([a-f0-9-]{36})(?:\/apply|\/application)?\/?$/i);
    if (ats) return url.hostname + ":" + ats[1].toLowerCase();
  }
  return url.href;
}

function companyName(record: SnapshotRow) {
  if (record.company?.trim()) return record.company.trim().slice(0, 120);
  const slug = record.source_slug?.trim() ?? "";
  const known = companyNames.get(slug.toLowerCase());
  if (known) return known;
  const hostName = slug.split(/[/:.]/)[0] || slug;
  return hostName.replace(/[-_]+/g, " ").replace(/(^|\s)[a-z]/g, letter => letter.toUpperCase()).slice(0, 120);
}

function listing(row: SnapshotRow, known: Set<string>, seen: Set<string>) {
  const url = listingUrl(row.apply_url);
  if (!url) return;
  const key = identity(url);
  if (known.has(key) || seen.has(key)) return;
  const rawDate = row.published.replace(" ", "T").replace(/\+00$/, "Z");
  if (!Number.isFinite(Date.parse(rawDate))) return;
  const company = ["www.kkr.com", "kkr.com"].includes(url.hostname) ? "KKR" : companyName(row);
  const title = row.title.trim().slice(0, 160);
  if (!company || !title) return;
  const originalPlace = row.location?.trim() ?? "";
  const place = row.country === "IN" && !indianPlace.test(originalPlace)
    ? [originalPlace, "India"].filter(Boolean).join(" · ") : originalPlace;
  const india = indianPlace.test(place);
  const remote = (row.remote || remoteWord.test(place)) && !/\bhybrid\b/i.test(place);
  const fromIndia = remote && (row.country === "IN" || eligible.test(place)) && !/(except|excluding|only outside)/i.test(place);
  const location = (remote && !remoteWord.test(place) ? ["Remote", place].filter(Boolean).join(" · ") : place).slice(0, 350);
  seen.add(key);
  return {
    id: createHash("sha256").update(url.href).digest("hex"),
    company, title, location, url: url.href, source_date: rawDate,
    matched: tech.test(title) && (india || fromIndia), market: india ? "india" : "",
    remote_status: remote ? fromIndia ? "india" : "unknown" : "",
  };
}

async function main() {
  const [path, snapshot, source = "openapply"] = process.argv.slice(2);
  if (source !== "openapply" && source !== "stapply") throw new Error("Choose openapply or stapply as the snapshot source.");
  const boardId = source + ":snapshot";
  if (!path || !snapshot || !/^\d{4}-\d{2}-\d{2}$/.test(snapshot) || !Number.isFinite(Date.parse(snapshot))) {
    throw new Error("Pass the exported NDJSON path and snapshot date (YYYY-MM-DD).");
  }
  const sql = database();
  const known = new Set<string>();
  const boundaries = ["", "4", "8", "c", ""];
  await Promise.all(boundaries.slice(0, -1).map(async (lower, index) => {
    const upper = boundaries[index + 1];
    let cursor: string | null = null;
    while (true) {
      const page = await sql`SELECT id, url FROM shortlist.collection_jobs
        WHERE id >= ${lower} AND (${upper} = '' OR id < ${upper})
          AND (${cursor}::text IS NULL OR id > ${cursor}) AND board_id <> ${boardId}
        ORDER BY id LIMIT 10000` as { id: string; url: string }[];
      for (const row of page) {
        const url = listingUrl(row.url);
        if (url) known.add(identity(url));
      }
      if (page.length < 10000) return;
      cursor = page[page.length - 1].id;
    }
  }));
  console.log(JSON.stringify({ source, snapshot, existingListingKeys: known.size }));
  const run = randomUUID();
  const [, , tasks] = await sql.transaction([
    sql`INSERT INTO shortlist.collection_boards(id,provider,slug,company,enabled)
      VALUES (${boardId},${source},'snapshot',${snapshotSources[source]},false)
      ON CONFLICT (id) DO NOTHING`,
    sql`INSERT INTO shortlist.collection_runs(id) VALUES (${run}::uuid) ON CONFLICT DO NOTHING`,
    sql`INSERT INTO shortlist.collection_tasks(run_id,board_id,stage,detail,lease_until)
      SELECT ${run}::uuid,${boardId},'saving',${"Snapshot " + snapshot},now()+interval '15 minutes'
      WHERE EXISTS (SELECT 1 FROM shortlist.collection_runs WHERE id=${run}::uuid) RETURNING run_id`,
  ]);
  if (!tasks.length) throw new Error("A collection scan is already running.");
  console.log(JSON.stringify({ source, snapshot, run }));
  const seen = new Set<string>();
  let saved = 0;
  let matches = 0;
  const batch: NonNullable<ReturnType<typeof listing>>[] = [];
  async function saveBatch() {
    if (!batch.length) return;
    const [progress] = await sql`WITH stored AS (
      INSERT INTO shortlist.collection_jobs
          (id,board_id,company,title,location,url,source_date,date_label,source_run,sort_at,matched,market,remote_status,open)
        SELECT j.id,${boardId},j.company,j.title,j.location,j.url,j.source_date,'Published',${run}::uuid,
          j.source_date,j.matched,j.market,j.remote_status,false
        FROM jsonb_to_recordset(${JSON.stringify(batch)}::jsonb) AS j
          (id text,company text,title text,location text,url text,source_date timestamptz,
           matched boolean,market text,remote_status text)
        ON CONFLICT (id) DO UPDATE SET company=excluded.company,title=excluded.title,location=excluded.location,
          source_date=excluded.source_date,source_run=excluded.source_run,sort_at=excluded.sort_at,
          matched=excluded.matched,market=excluded.market,remote_status=excluded.remote_status
        WHERE shortlist.collection_jobs.board_id=${boardId}
        RETURNING matched
      ), batch AS (
        SELECT count(*)::int AS listed, count(*) FILTER (WHERE matched)::int AS matched FROM stored
      )
      UPDATE shortlist.collection_tasks AS task SET updated_at=now(),lease_until=now()+interval '15 minutes',
        listed=task.listed+batch.listed, matched=task.matched+batch.matched
      FROM batch WHERE run_id=${run}::uuid AND board_id=${boardId}
      RETURNING task.listed, task.matched`;
    saved = progress.listed;
    matches = progress.matched;
    batch.length = 0;
    if (saved % 20_000 === 0 || saved >= maxRows) console.log(JSON.stringify({ saved, maxRows }));
  }

  try {
    const lines = createInterface({ input: createReadStream(path, { encoding: "utf8" }), crlfDelay: Infinity });
    try {
      for await (const line of lines) {
        if (!line) continue;
        const row = listing(JSON.parse(line) as SnapshotRow, known, seen);
        if (!row) continue;
        batch.push(row);
        if (batch.length === batchSize) await saveBatch();
        if (seen.size >= maxRows) break;
      }
    } finally { lines.close(); }
    await saveBatch();
    if (!saved) throw new Error("The snapshot contained no importable rows.");
    const [, , , [added]] = await sql.transaction([
      sql`UPDATE shortlist.collection_jobs SET open=(source_run=${run}::uuid)
        WHERE board_id=${boardId} AND open IS DISTINCT FROM (source_run=${run}::uuid)`,
      sql`UPDATE shortlist.collection_tasks SET stage='done',listed=${saved},matched=${matches},updated_at=now(),lease_until=NULL
        WHERE run_id=${run}::uuid AND board_id=${boardId}`,
      sql`UPDATE shortlist.collection_runs SET finished_at=now() WHERE id=${run}::uuid`,
      sql`SELECT count(*)::int AS count FROM shortlist.collection_jobs j
        JOIN shortlist.collection_runs r ON r.id=j.source_run
        WHERE r.id=${run}::uuid AND j.first_seen >= r.created_at`,
    ]);
    console.log(JSON.stringify({ source, snapshot, saved, matches, newToCatalog: added.count, run }));
  } catch (error) {
    await sql.transaction([
      sql`UPDATE shortlist.collection_tasks SET stage='failed',detail='Snapshot import interrupted',lease_until=NULL,updated_at=now()
        WHERE run_id=${run}::uuid AND board_id=${boardId}`,
      sql`UPDATE shortlist.collection_runs SET finished_at=now() WHERE id=${run}::uuid`,
    ]);
    throw error;
  }
}

void main().catch(error => {
  console.error("Vacancy snapshot import failed.", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
