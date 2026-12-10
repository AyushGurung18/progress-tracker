import { randomUUID } from "node:crypto";
import { resolveMx } from "node:dns/promises";
import { extractText } from "unpdf";
import { database } from "../../../lib/database";
import { signedInUser } from "../../../lib/neon-auth";
import { initialDraft, resumeKinds, roleKinds } from "../../../lib/campaign-model";
import type { Draft, ResumeKind } from "../../../lib/campaign-model";
import { aiAvailable, extractVacancy, makeMessages, publicPage } from "../../../lib/vacancy-import";
import { cleanEmail } from "../../../lib/outreach";
import { firstWindow, validZone } from "../../../lib/campaign-schedule";
import { gmail, gmailAccess, gmailConfigured, pushTopic } from "../../../lib/gmail";
import { checkMailboxReplies, selectedResume } from "../../../lib/campaign-worker";

export const maxDuration = 45;
type Json = Record<string, unknown>;
const headers = { "Cache-Control": "private, no-store" };
const hosted = process.env.VERCEL === "1";
const campaignSchedulerConfigured = !hosted || Boolean(process.env.CRON_SECRET);
function json(value: unknown, status = 200) { return Response.json(value, { status, headers }); }
function error(message: string, status = 400) { return json({ error: message }, status); }
function text(value: unknown, limit: number) { return typeof value === "string" ? value.trim().slice(0, limit) : ""; }
function uuid(value: unknown): value is string {
  return typeof value === "string" && /^[a-z0-9]{8}-[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{12}$/i.test(value);
}
function httpsUrl(value: unknown) {
  try {
    const url = new URL(text(value, 2048));
    return url.protocol === "https:" && !url.username && !url.password ? url.href : "";
  } catch { return ""; }
}

const fields = {
  company: 120, role: 120, description: 20_000, skills: 750, painPoints: 2000, domain: 253,
  name: 120, contactRole: 120, timezone: 80, subject: 180, opening: 6000, bump: 6000, valueAdd: 6000,
} as const;

function draftFrom(data: unknown): Draft | null {
  if (!data || typeof data !== "object") return null;
  const source = data as Json;
  const draft = { ...initialDraft };
  for (const [key, limit] of Object.entries(fields) as [keyof typeof fields, number][]) draft[key] = text(source[key], limit);
  draft.applicationId = uuid(source.applicationId) ? source.applicationId : "";
  draft.url = httpsUrl(source.url);
  draft.linkedin = httpsUrl(source.linkedin);
  draft.email = cleanEmail(text(source.email, 254));
  draft.emailConfirmed = source.emailConfirmed === true && Boolean(draft.email);
  draft.attachResume = source.attachResume === true;
  const kind = roleKinds.find(kind => kind === source.kind);
  if (!kind || !validZone(draft.timezone)) return null;
  draft.kind = kind;
  draft.domain = draft.domain.toLowerCase().replace(/^www\./, "");
  if (draft.domain && !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(draft.domain)) return null;
  return draft;
}

async function verify(email: string) {
  const key = process.env.HUNTER_API_KEY;
  if (!key) {
    const mx = await resolveMx(email.split("@")[1]).catch(() => []);
    return { status: mx.some(record => record.exchange && record.exchange !== ".") ? "Mail domain found · mailbox unverified" : "Mail domain could not be confirmed", verified: false };
  }
  const url = "https://api.hunter.io/v2/email-verifier?" + new URLSearchParams({ email, api_key: key });
  const response = await fetch(url, { signal: AbortSignal.timeout(23000), cache: "no-store" });
  if (response.status === 202) return { status: "Hunter check pending. Check again shortly.", verified: false };
  if (!response.ok) throw new Error("Hunter could not verify the address (" + response.status + ").");
  const body = await response.json();
  const status = typeof body.data?.status === "string" ? body.data.status : "unknown";
  return { status: "Hunter · " + status, verified: status === "valid" };
}

async function uploadResume(user: string, form: FormData) {
  const kind = form.get("kind");
  if (!resumeKinds.includes(kind as ResumeKind)) return error("Choose a résumé type.");
  const file = form.get("pdf");
  const pitch = text(form.get("pitch"), 1400);
  const portfolio = httpsUrl(form.get("portfolio"));
  if (text(form.get("portfolio"), 2048) && !portfolio) return error("Enter a public HTTPS portfolio link.");
  let base64: string | null = null, filename = "", resume = text(form.get("resume"), 24000);
  if (file instanceof File && file.size) {
    if (file.size > 3_000_000) return error("Use a PDF under 3 MB.");
    const bytes = Buffer.from(await file.arrayBuffer());
    if (bytes.subarray(0, 5).toString() !== "%PDF-") return error("Choose a valid PDF résumé.");
    base64 = bytes.toString("base64");
    filename = file.name.slice(0, 120);
    if (!resume) {
      try {
        resume = (await extractText(new Uint8Array(bytes), { mergePages: true })).text.trim().slice(0, 24000);
      } catch { return error("The PDF could not be read. Enter résumé text or try another PDF."); }
    }
  }

  const sql = database();
  await sql`INSERT INTO shortlist.outreach_resumes (user_id, kind, pdf, filename, resume_text, pitch, portfolio)
    VALUES (${user}, ${kind as string}, decode(${base64},'base64'), ${filename}, ${resume}, ${pitch}, ${portfolio})
    ON CONFLICT (user_id, kind) DO UPDATE SET pdf = COALESCE(EXCLUDED.pdf, shortlist.outreach_resumes.pdf),
      filename = CASE WHEN EXCLUDED.pdf IS NULL THEN shortlist.outreach_resumes.filename ELSE EXCLUDED.filename END,
      resume_text = CASE WHEN EXCLUDED.pdf IS NULL AND EXCLUDED.resume_text = '' THEN shortlist.outreach_resumes.resume_text
        ELSE EXCLUDED.resume_text END, pitch = EXCLUDED.pitch, portfolio = EXCLUDED.portfolio`;
  return json({ ok: true });
}

export async function GET() {
  try {
    const user = await signedInUser();
    if (!user) return error("Sign in to use personal campaigns.", 401);
    const sql = database();
    const [campaigns, resumes, [mailbox]] = await sql.transaction([
      sql`SELECT id, draft, state, sent_count, next_at, detail, thread_id FROM shortlist.outreach_campaigns
        WHERE user_id = ${user.id} ORDER BY updated_at DESC LIMIT 200`,
      sql`SELECT kind, filename, pitch, portfolio, resume_text <> '' AS has_text FROM shortlist.outreach_resumes WHERE user_id = ${user.id}`,
      sql`SELECT address, COALESCE(watch_until > now(), false) AS watching FROM shortlist.outreach_mailboxes WHERE user_id = ${user.id}`,
    ]);
    return json({
      campaigns, resumes, mailbox: mailbox?.address ?? "", gmailConfigured,
      gmailPush: Boolean(pushTopic && process.env.GMAIL_PUBSUB_SERVICE_ACCOUNT && process.env.GMAIL_PUBSUB_AUDIENCE && mailbox?.watching),
      hosted, campaignSchedulerConfigured, aiConfigured: await aiAvailable(), hunterConfigured: Boolean(process.env.HUNTER_API_KEY),
    });
  } catch { return error("Could not load your campaigns.", 503); }
}

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return error("Invalid origin.", 403);
  try {
    const user = await signedInUser();
    if (!user) return error("Sign in to use personal campaigns.", 401);
    if (request.headers.get("content-type")?.startsWith("multipart/form-data")) {
      if (Number(request.headers.get("content-length")) > 3_100_000) return error("Use a PDF under 3 MB.");
      return await uploadResume(user.id, await request.formData());
    }
    const raw = await request.text();
    if (raw.length > 110000) return error("The request is too large.");
    let input: Json;
    try { input = JSON.parse(raw); } catch { return error("Invalid request."); }
    if (!input || typeof input !== "object") return error("Invalid request.");
    const sql = database();

    if (input.action === "import") {
      const source = text(input.description, 20_000);
      const url = httpsUrl(input.url);
      if (!source && !url) return error("Enter a public job post URL or paste a job description.");
      try { return json(extractVacancy(source, !source && url ? await publicPage(url) : "")); }
      catch (reason) { return error(reason instanceof Error && /paste|public HTTPS|job page|Too many/i.test(reason.message)
        ? reason.message : "Could not fetch the job page. Paste the description instead."); }
    }
    if (input.action === "verify") {
      const email = cleanEmail(text(input.email, 254));
      if (!email) return error("Enter one email address.");
      return json(await verify(email));
    }
    if (input.action === "messages") {
      const draft = draftFrom(input.draft);
      if (!draft?.role || !draft.description) return error("Add a role title and job description before drafting.");
      const rows = await sql`SELECT kind, pitch, portfolio, resume_text FROM shortlist.outreach_resumes
        WHERE user_id = ${user.id} AND kind IN (${draft.kind}, 'Master')`;
      const master = rows.find(row => row.kind === "Master");
      const selected = rows.find(row => row.kind === draft.kind) ?? master;
      const resume = selected?.resume_text || master?.resume_text || "";
      if (input.ai === true && !resume) return error("Add résumé text or a PDF for this role type or the Master profile before generating an AI hook.");
      if (input.ai === true && !await aiAvailable()) return error("The AI provider has no enabled model. Use the local draft or configure an available model.", 503);
      return json(await makeMessages(draft, resume, { pitch: selected?.pitch ?? "", portfolio: selected?.portfolio ?? "" }, user.name, input.ai === true));
    }
    if (input.action === "check-gmail") {
      if (!gmailConfigured) return error("Set up Gmail OAuth first.", 503);
      const [mailbox] = await sql`SELECT address, refresh_secret FROM shortlist.outreach_mailboxes WHERE user_id = ${user.id}`;
      if (!mailbox) return error("Connect Gmail first.", 409);
      let access: string;
      try {
        access = await gmailAccess(mailbox.refresh_secret);
        const profile = await gmail<{ emailAddress: string }>(access, "/profile");
        if (profile.emailAddress?.toLowerCase() !== mailbox.address) {
          return error("Gmail returned a different mailbox. Reconnect your Gmail account.", 409);
        }
      } catch {
        return error("Could not access your Gmail account. Try again or reconnect Gmail.", 503);
      }
      const failed = await checkMailboxReplies(user.id, access, mailbox.address);
      return json({ failed });
    }

    if (input.action === "disconnect") {
      const [active] = await sql`SELECT 1 FROM shortlist.outreach_campaigns WHERE user_id = ${user.id} AND state = 'active' LIMIT 1`;
      if (active) return error("Stop active sequences before disconnecting this mailbox.", 409);
      const [removed] = await sql`DELETE FROM shortlist.outreach_mailboxes WHERE user_id = ${user.id}
        AND (lease_until IS NULL OR lease_until < now()) RETURNING user_id`;
      return removed ? json({ ok: true }) : error("The mailbox is busy or already disconnected.", 409);
    }
    if (input.action === "save") {
      const draft = draftFrom(input.draft);
      if (!draft?.company || !draft.role || !/[\p{L}\p{N}]/u.test(draft.company)) return error("Enter a company, role, and valid company time zone.");
      if (input.id == null) {
        const id = randomUUID();
        await sql`INSERT INTO shortlist.outreach_campaigns (id, user_id, draft) VALUES (${id}, ${user.id}, ${JSON.stringify(draft)}::jsonb)`;
        return json({ id });
      }
      if (!uuid(input.id)) return error("Invalid campaign.");
      const [row] = await sql`UPDATE shortlist.outreach_campaigns SET draft = ${JSON.stringify(draft)}::jsonb, updated_at = now()
        WHERE id = ${input.id} AND user_id = ${user.id} AND state = 'draft' RETURNING id`;
      return row ? json(row) : error("Only unscheduled drafts can be edited.", 409);
    }

    if (!uuid(input.id)) return error("Invalid campaign.");
    if (input.action === "launch") {
      if (input.approved !== true) return error("Review and approve the three messages before scheduling.");
      if (!gmailConfigured) return error("Configure Gmail OAuth before scheduling.", 503);
      if (!campaignSchedulerConfigured) return error("Set up the hosted campaign scheduler before scheduling.", 503);
      const [row] = await sql`SELECT c.draft FROM shortlist.outreach_campaigns c
        JOIN shortlist.outreach_mailboxes m ON m.user_id = c.user_id
        WHERE c.id = ${input.id} AND c.user_id = ${user.id} AND c.state = 'draft'`;
      const draft = draftFrom(row?.draft);
      if (!draft) return error("Connect Gmail and save a draft before scheduling.");
      if (!draft.email || !draft.emailConfirmed || !draft.subject || !draft.opening || !draft.bump || !draft.valueAdd) {
        return error("Confirm the address and fill in all three messages.");
      }
      if (draft.attachResume && !await selectedResume(user.id, draft.kind)) return error("Upload a matching or master résumé PDF, or turn off attachment.");
      const [scheduled] = await sql`UPDATE shortlist.outreach_campaigns c SET state = 'active',
        next_at = ${firstWindow(new Date(), draft.timezone)}::timestamptz, updated_at = now()
        WHERE c.id = ${input.id} AND c.user_id = ${user.id} AND c.state = 'draft' AND c.draft = ${JSON.stringify(row.draft)}::jsonb
          AND EXISTS (SELECT 1 FROM shortlist.outreach_mailboxes m WHERE m.user_id = c.user_id) RETURNING next_at`;
      return scheduled ? json(scheduled) : error("The draft or mailbox changed. Reload and try again.", 409);
    }
    const target = input.action === "stop" ? "stopped" : input.action === "replied" ? "replied" : input.action === "interview" ? "interview" : "";
    if (!target) return error("Unknown campaign action.");
    const [row] = await sql`UPDATE shortlist.outreach_campaigns SET state = ${target}, next_at = NULL, detail = '', updated_at = now()
      WHERE id = ${input.id} AND user_id = ${user.id} AND state <> 'draft' RETURNING id`;
    return row ? json(row) : error("Campaign was not found.", 404);
  } catch (reason) {
    const message = reason instanceof Error && /^(?:The (?:AI provider|résumé)|Hunter could not)/.test(reason.message)
      ? reason.message : "Could not complete the campaign request.";
    return error(message, 503);
  }
}
