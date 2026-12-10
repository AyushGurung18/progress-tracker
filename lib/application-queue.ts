import { checkQueuedPostings } from "./application-queue-boards";
import { database } from "./database";

const batchSize = 108;
const supported = "^https://((job-)?boards(\\.eu)?\\.greenhouse\\.io|jobs\\.ashbyhq\\.com|jobs(\\.eu)?\\.lever\\.co|jobs\\.smartrecruiters\\.com)/";
const eligibilityFlag = "work authorization and (visa )?sponsorship (still )?need review";
const eligibilityNote = "The source flagged work authorization or visa sponsorship for review. Confirm eligibility before applying.";
type Pending = { url: string; role: string; revision: string };
type Result = { stage: string };

export async function scanApplicationQueue(owner: string) {
  const sql = database();
  const eligible = await sql`WITH changed AS (
    UPDATE shortlist.application_activity
    SET stage = 'Needs input', receipt = ${eligibilityNote}, updated_at = now(),
        history = history || jsonb_build_array(jsonb_build_object('stage', 'Needs input', 'time', now(), 'detail', ${eligibilityNote}::text))
    WHERE owner_email = ${owner} AND stage = 'Queued'
      AND recipient NOT ILIKE 'Freelance project%'
      AND (history->0->>'detail') ~* ${eligibilityFlag}
    RETURNING 1
  ) SELECT count(*)::int AS count FROM changed`;

  const rows = await sql`SELECT url, role, updated_at::text AS revision
    FROM shortlist.application_activity
    WHERE owner_email = ${owner} AND stage IN ('Queued', 'Ready')
      AND recipient NOT ILIKE 'Freelance project%'
      AND url ~* ${supported}
      AND (queue_checked_at IS NULL OR queue_checked_at < now() - interval '24 hours')
    ORDER BY CASE WHEN stage = 'Queued' THEN 0 ELSE 1 END, priority, updated_at DESC, url, role
    LIMIT ${batchSize}` as Pending[];

  const checks = await checkQueuedPostings(rows);
  const changed = checks.length ? await sql`WITH results AS (
    SELECT * FROM jsonb_to_recordset(${JSON.stringify(checks)}::jsonb)
      AS r(url text, role text, revision text, stage text, detail text)
    )
    UPDATE shortlist.application_activity a
    SET stage = coalesce(r.stage, a.stage),
        queue_checked_at = now(),
        updated_at = CASE WHEN r.stage IS DISTINCT FROM a.stage AND r.stage IS NOT NULL THEN now() ELSE a.updated_at END,
        receipt = CASE WHEN r.stage IS NOT NULL OR a.stage = 'Queued' THEN r.detail ELSE a.receipt END,
        history = CASE WHEN r.stage IS DISTINCT FROM a.stage AND r.stage IS NOT NULL
          THEN a.history || jsonb_build_array(jsonb_build_object('stage',r.stage,'time',now(),'detail',r.detail))
          ELSE a.history END
    FROM results r
    WHERE a.owner_email = ${owner} AND a.url = r.url AND a.role = r.role
      AND a.stage IN ('Queued','Ready') AND a.updated_at = r.revision::timestamptz
      AND (a.queue_checked_at IS NULL OR a.queue_checked_at < now() - interval '24 hours')
    RETURNING coalesce(r.stage, 'Unverified') AS stage` as Result[] : [];

  return {
    checked: changed.length,
    ready: changed.filter(result => result.stage === "Ready").length,
    closed: changed.filter(result => result.stage === "Closed").length,
    needsInput: Number(eligible[0]?.count ?? 0) + changed.filter(result => result.stage === "Needs input").length,
    unverified: changed.filter(result => result.stage === "Unverified").length,
    more: rows.length === batchSize,
  };
}

export async function recordApplicationSubmission(owner: string, url: string, role: string, receipt: string) {
  const sql = database();
  const [saved] = await sql`UPDATE shortlist.application_activity
    SET stage = 'Submitted', receipt = ${receipt}, submitted_at = now(), updated_at = now(),
        history = history || jsonb_build_array(jsonb_build_object('stage','Submitted','time',now(),'detail',${receipt}::text))
    WHERE owner_email = ${owner} AND url = ${url} AND role = ${role}
      AND stage IN ('Queued','Ready','Needs input','Unconfirmed','Attempting')
    RETURNING 1`;
  return Boolean(saved);
}
