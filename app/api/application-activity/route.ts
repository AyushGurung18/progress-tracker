import { activityStages, designations } from "../../../lib/application-activity";
import { database } from "../../../lib/database";
import { signedInUser } from "../../../lib/neon-auth";

const size = 30;
const headers = { "Cache-Control": "private, no-store" };
function json(value: unknown, status = 200) {
  return Response.json(value, { status, headers });
}

export async function GET(request: Request) {
  try {
    const user = await signedInUser();
    if (!user) return json({ error: "Sign in to view your application activity." }, 401);
    if (!user.emailVerified) return json({ error: "Verify your email to view your application activity." }, 403);
    const args = new URL(request.url).searchParams;
    const stage = args.get("stage") ?? "";
    const designation = args.get("designation") ?? "";
    const search = (args.get("q") ?? "").toLowerCase().trim().slice(0, 120);
    const page = Number(args.get("page") ?? 0);
    if (!Number.isInteger(page) || page < 0 || page > 10000
      || (stage && !activityStages.some(value => value === stage))
      || (designation && !designations.some(value => value === designation))) {
      return json({ error: "Invalid activity filters." }, 400);
    }
    const email = user.email.trim().toLowerCase();
    const sql = database();
    const [rows, totals] = await sql.transaction([
      sql`SELECT url, role, employer, location, designation, stage, recipient, channel, materials, receipt, history,
          submitted_at, follow_up_on, updated_at
        FROM shortlist.application_activity
        WHERE owner_email = ${email} AND (${stage}='' OR stage = ${stage})
          AND (${designation}='' OR designation = ${designation})
          AND (${search}='' OR position(${search} IN lower(concat_ws(' ', employer, role, recipient, location)))>0)
        ORDER BY CASE stage WHEN 'Deferred' THEN 2 WHEN 'Queued' THEN 1 ELSE 0 END, priority, updated_at DESC, employer, role, url
        LIMIT ${size + 1} OFFSET ${page * size}`,
      sql`SELECT designation, stage, count(*)::int AS total FROM shortlist.application_activity
        WHERE owner_email = ${email} GROUP BY designation, stage`,
    ]);
    return json({ rows: rows.slice(0, size), more: rows.length > size, totals });
  } catch {
    return json({ error: "Could not load application activity." }, 503);
  }
}
