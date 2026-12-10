import { activityStages, designations } from "../../../lib/application-activity";
import { database } from "../../../lib/database";
import { signedInUser } from "../../../lib/neon-auth";
import { recordApplicationSubmission, scanApplicationQueue } from "../../../lib/application-queue";
import { roleKinds } from "../../../lib/campaign-model";
import { selectedResume } from "../../../lib/campaign-worker";

export const maxDuration = 45;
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
    const resume = args.get("resume");
    if (resume !== null) {
      const kind = roleKinds.find(kind => kind === resume);
      if (!kind) return json({ error: "Invalid résumé type." }, 400);
      const file = await selectedResume(user.id, kind);
      if (!file) return json({ error: "Upload a PDF in the Résumé Library first." }, 404);
      const name = file.filename.replace(/[^a-z0-9._ -]/gi, "_").slice(0, 120) || "Resume.pdf";
      return new Response(new Uint8Array(Buffer.from(file.base64, "base64")), {
        headers: { ...headers, "Content-Type": "application/pdf", "Content-Disposition": 'attachment; filename="' + name + '"' },
      });
    }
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
    const [rows, totals, resumes] = await sql.transaction([
      sql`SELECT url, role, employer, location, designation, stage, recipient, channel, materials, receipt, history,
          submitted_at, follow_up_on, updated_at, queue_checked_at
        FROM shortlist.application_activity
        WHERE owner_email = ${email} AND (${stage}='' OR stage = ${stage})
          AND (${designation}='' OR designation = ${designation})
          AND (${search}='' OR position(${search} IN lower(concat_ws(' ', employer, role, recipient, location)))>0)
        ORDER BY CASE stage WHEN 'Ready' THEN 0 WHEN 'Queued' THEN 2 WHEN 'Needs input' THEN 3 WHEN 'Deferred' THEN 4 WHEN 'Closed' THEN 5 ELSE 1 END,
          priority, updated_at DESC, employer, role, url
        LIMIT ${size + 1} OFFSET ${page * size}`,
      sql`SELECT designation, stage, count(*)::int AS total FROM shortlist.application_activity
        WHERE owner_email = ${email} GROUP BY designation, stage`,
      sql`SELECT kind, filename FROM shortlist.outreach_resumes
        WHERE user_id = ${user.id} AND pdf IS NOT NULL`,
    ]);
    return json({ rows: rows.slice(0, size), more: rows.length > size, totals, resumes });
  } catch {
    return json({ error: "Could not load application activity." }, 503);
  }
}

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return json({ error: "Invalid origin." }, 403);
  try {
    const user = await signedInUser();
    if (!user) return json({ error: "Sign in to update application activity." }, 401);
    if (!user.emailVerified) return json({ error: "Verify your email to update application activity." }, 403);
    const raw = await request.text();
    if (raw.length > 5000) return json({ error: "Request is too large." }, 413);
    const incoming: unknown = JSON.parse(raw);
    if (!incoming || typeof incoming !== "object") return json({ error: "Invalid activity update." }, 400);
    const input = incoming as Record<string, unknown>;
    const email = user.email.trim().toLowerCase();
    if (input.action === "scan") return json(await scanApplicationQueue(email));
    if (input.action === "record-submission") {
      const { url, role, receipt } = input;
      if (typeof url !== "string" || !url || url.length > 2048 || typeof role !== "string" || !role || role.length > 250
        || typeof receipt !== "string" || !receipt.trim() || receipt.length > 1000) {
        return json({ error: "Add the employer’s confirmation before recording the submission." }, 400);
      }
      const saved = await recordApplicationSubmission(email, url, role, receipt.trim());
      return saved ? json({ ok: true }) : json({ error: "This application has changed. Refresh and try again." }, 409);
    }
    return json({ error: "Invalid activity update." }, 400);
  } catch (error) {
    if (error instanceof SyntaxError) return json({ error: "Invalid activity update." }, 400);
    return json({ error: "Could not update application activity." }, 503);
  }
}
