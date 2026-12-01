import { randomUUID } from "node:crypto";
import { database } from "./database";
import { dayOffsets } from "./campaign-model";
import type { Campaign, RoleKind } from "./campaign-model";
import { addDays, dayInZone, firstWindow, sendSpacing, tomorrowWindow, validZone, withinWindow } from "./campaign-schedule";
import { beginWatch, getThread, gmail, gmailAccess, gmailConfigured, messageHeader, pushTopic, rawEmail, replied } from "./gmail";
import type { GmailMessage } from "./gmail";

type Mailbox = { user_id: string; address: string; refresh_secret: string; next_send_at: string | null; watch_until: string | null };
type RunCampaign = Campaign & { user_id: string; first_day: string | null };
type Reservation = { company_day: string; rfc_id: string };
const senderZone = process.env.SHORTLIST_SENDER_TIMEZONE ?? "Asia/Kolkata";
const dailyCap = 25;

export async function selectedResume(user: string, kind: RoleKind) {
  const sql = database();
  const [file] = await sql`SELECT filename, encode(pdf,'base64') AS base64 FROM shortlist.outreach_resumes
    WHERE user_id = ${user} AND kind IN (${kind}, 'Master') AND pdf IS NOT NULL
    ORDER BY (kind = ${kind}) DESC LIMIT 1`;
  return file as { filename: string; base64: string } | undefined;
}

async function note(campaign: RunCampaign, detail: string, review = false) {
  const sql = database();
  await sql`UPDATE shortlist.outreach_campaigns SET detail = ${detail}, next_at = CASE WHEN ${review} THEN NULL ELSE next_at END,
    state = CASE WHEN ${review} THEN 'review' ELSE state END
    WHERE id = ${campaign.id} AND user_id = ${campaign.user_id} AND state = 'active'`;
}

async function stopOnReply(campaign: RunCampaign) {
  const sql = database();
  await sql`UPDATE shortlist.outreach_campaigns SET state = 'replied', next_at = NULL,
    detail = 'Incoming message detected in Gmail.', updated_at = now()
    WHERE id = ${campaign.id} AND state IN ('active','done','review')`;
}

export async function checkMailboxReplies(user: string, access: string, sender: string) {
  const sql = database();
  const rows = await sql`SELECT id, thread_id FROM shortlist.outreach_campaigns
    WHERE user_id = ${user} AND thread_id IS NOT NULL AND state IN ('active','done','review')
      AND (state = 'active' OR updated_at > now() - interval '30 days')
    ORDER BY updated_at DESC LIMIT 25` as RunCampaign[];
  const results = await Promise.allSettled(rows.map(async campaign => {
    const thread = await getThread(access, campaign.thread_id!);
    if (replied(thread, sender)) await stopOnReply(campaign);
  }));
  return results.filter(result => result.status === "rejected").length;
}

async function finalize(campaign: RunCampaign, reservation: Reservation, result: GmailMessage) {
  const sql = database();
  const sent = campaign.sent_count + 1;
  const next = sent < dayOffsets.length
    ? tomorrowWindow(new Date(), campaign.draft.timezone, addDays(campaign.first_day || reservation.company_day, dayOffsets[sent]))
    : null;
  const spacing = sendSpacing(new Date());
  await sql.transaction([
    sql`UPDATE shortlist.outreach_send_log SET state = 'sent'
      WHERE campaign_id = ${campaign.id} AND step = ${sent}`,
    sql`UPDATE shortlist.outreach_campaigns
      SET sent_count = ${sent}, first_day = COALESCE(first_day, ${reservation.company_day}::date),
        thread_id = ${result.threadId}, last_message_id = ${result.id},
        next_at = CASE WHEN state = 'active' THEN ${next}::timestamptz ELSE NULL END,
        state = CASE WHEN state = 'active' AND ${sent} = 3 THEN 'done' ELSE state END,
        detail = '', updated_at = now()
      WHERE id = ${campaign.id} AND sent_count = ${campaign.sent_count}`,
    sql`UPDATE shortlist.outreach_mailboxes SET next_send_at = GREATEST(COALESCE(next_send_at, now()), ${spacing}::timestamptz)
      WHERE user_id = ${campaign.user_id}`,
  ]);
}

async function recover(campaign: RunCampaign, reservation: Reservation, access: string) {
  const query = new URLSearchParams({ q: "in:sent rfc822msgid:" + reservation.rfc_id.slice(1, -1), maxResults: "1" });
  const result = await gmail<{ messages?: GmailMessage[] }>(access, "/messages?" + query);
  const message = result.messages?.[0];
  if (!message?.id || !message.threadId) {
    await note(campaign, "Gmail did not confirm this send. Check Sent before starting another sequence.", true);
    return false;
  }
  await finalize(campaign, reservation, message);
  return true;
}

async function deliver(campaign: RunCampaign, mailbox: Mailbox, access: string, lease: string) {
  const sql = database();
  const { draft } = campaign;
  const step = campaign.sent_count + 1;
  const [prior] = await sql`SELECT company_day::text, rfc_id FROM shortlist.outreach_send_log
    WHERE campaign_id = ${campaign.id} AND step = ${step}` as Reservation[];
  if (prior) return recover(campaign, prior, access);

  let previous: string | undefined;
  if (step > 1) {
    if (!campaign.thread_id) { await note(campaign, "The original Gmail thread is unavailable.", true); return false; }
    const messages = await getThread(access, campaign.thread_id);
    if (replied(messages, mailbox.address)) { await stopOnReply(campaign); return false; }
    const lastSent = [...messages].reverse().find(message => message.labelIds?.includes("SENT"));
    previous = lastSent && messageHeader(lastSent, "Message-ID").trim();
    if (!previous || !/^<[^<>\s]+>$/.test(previous)) {
      await note(campaign, "The Gmail thread is missing a usable message ID.", true);
      return false;
    }
  }

  const attachment = step === 1 && draft.attachResume ? await selectedResume(campaign.user_id, draft.kind) : undefined;
  if (step === 1 && draft.attachResume && !attachment) {
    await note(campaign, "The selected résumé PDF is unavailable.", true);
    return false;
  }

  const now = new Date();
  if (!withinWindow(now, draft.timezone)) {
    await sql`UPDATE shortlist.outreach_campaigns SET next_at = ${firstWindow(now, draft.timezone)}::timestamptz
      WHERE id = ${campaign.id} AND state = 'active'`;
    return false;
  }

  const companyDay = dayInZone(now, draft.timezone);
  const senderDay = dayInZone(now, validZone(senderZone) ? senderZone : "Asia/Kolkata");
  const company = draft.company.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  const rfcID = "<" + campaign.id + "." + step + "@shortlist.invalid>";
  const [reservation] = await sql`INSERT INTO shortlist.outreach_send_log
      (campaign_id, user_id, step, company_key, domain, company_day, sender_day, rfc_id)
    SELECT c.id, c.user_id, ${step}, ${company}, ${draft.domain || null},
      ${companyDay}::date, ${senderDay}::date, ${rfcID}
    FROM shortlist.outreach_campaigns c JOIN shortlist.outreach_mailboxes m ON m.user_id = c.user_id
    WHERE c.id = ${campaign.id} AND c.state = 'active' AND c.sent_count = ${campaign.sent_count}
      AND m.lease_id = ${lease}::uuid AND m.lease_until > now()
      AND (SELECT count(*) FROM shortlist.outreach_send_log
        WHERE user_id = c.user_id AND sender_day = ${senderDay}::date) < ${dailyCap}
    ON CONFLICT DO NOTHING RETURNING company_day::text, rfc_id` as Reservation[];
  if (!reservation) {
    await sql`UPDATE shortlist.outreach_campaigns SET next_at = ${tomorrowWindow(now, draft.timezone)}::timestamptz,
        detail = 'Deferred by the daily limit or same-company guard.'
      WHERE id = ${campaign.id} AND state = 'active' AND sent_count = ${campaign.sent_count}`;
    return false;
  }

  const [active] = await sql`SELECT 1 FROM shortlist.outreach_campaigns WHERE id = ${campaign.id} AND state = 'active'`;
  if (!active) return false;

  const body = [draft.opening, draft.bump, draft.valueAdd][step - 1];
  let accepted: GmailMessage;
  try {
    accepted = await gmail<GmailMessage>(access, "/messages/send", {
      raw: rawEmail({ from: mailbox.address, to: draft.email, subject: draft.subject, text: body, id: rfcID, previous, attachment }),
      ...(campaign.thread_id ? { threadId: campaign.thread_id } : {}),
    });
    if (!accepted.threadId || !accepted.id) throw new Error("Gmail did not return a message ID.");
  } catch {
    await sql`UPDATE shortlist.outreach_send_log SET state = 'uncertain' WHERE campaign_id = ${campaign.id} AND step = ${step}`;
    await note(campaign, "Gmail could not confirm delivery. Check your Sent folder before retrying.", true);
    return false;
  }
  await finalize(campaign, reservation, accepted);
  return true;
}

export async function checkCampaigns(owner?: string) {
  if (!gmailConfigured || !process.env.DATABASE_URL) return { enabled: false, sent: 0 };
  const sql = database();
  const mailboxes = await sql`SELECT m.user_id FROM shortlist.outreach_mailboxes m
    WHERE (${owner ?? null}::text IS NULL OR m.user_id = ${owner ?? null})
      AND EXISTS (SELECT 1 FROM shortlist.outreach_campaigns c WHERE c.user_id = m.user_id
      AND (c.state = 'active' OR (c.state IN ('done','review') AND c.thread_id IS NOT NULL
        AND c.updated_at > now() - interval '30 days')))
    ORDER BY m.next_send_at NULLS FIRST LIMIT 8`;
  const results = await Promise.allSettled(mailboxes.map(async row => {
    const lease = randomUUID();
    const [mailbox] = await sql`UPDATE shortlist.outreach_mailboxes
      SET lease_id = ${lease}::uuid, lease_until = now() + interval '90 seconds'
      WHERE user_id = ${row.user_id} AND (lease_until IS NULL OR lease_until < now()) RETURNING *` as Mailbox[];
    if (!mailbox) return false;
    try {
      const access = await gmailAccess(mailbox.refresh_secret);
      await checkMailboxReplies(mailbox.user_id, access, mailbox.address);
      if (pushTopic && (!mailbox.watch_until || Date.parse(mailbox.watch_until) < Date.now() + 86400_000)) {
        try {
          const expires = await beginWatch(access);
          await sql`UPDATE shortlist.outreach_mailboxes SET watch_until = ${expires}::timestamptz WHERE user_id = ${mailbox.user_id}`;
        } catch { /* Live thread checks still protect sends if push is unavailable. */ }
      }
      if (mailbox.next_send_at && Date.parse(mailbox.next_send_at) > Date.now()) return false;
      const [campaign] = await sql`SELECT *, first_day::text FROM shortlist.outreach_campaigns
        WHERE user_id = ${mailbox.user_id} AND state = 'active' AND next_at <= now() AND sent_count < 3
        ORDER BY next_at LIMIT 1` as RunCampaign[];
      if (!campaign) return false;
      try {
        return await deliver(campaign, mailbox, access, lease);
      } catch {
        await note(campaign, "The Gmail check could not finish. The next cycle will retry.");
        return false;
      }
    } finally {
      await sql`UPDATE shortlist.outreach_mailboxes SET lease_id = NULL, lease_until = NULL
        WHERE user_id = ${mailbox.user_id} AND lease_id = ${lease}::uuid`;
    }
  }));
  return {
    enabled: true,
    sent: results.filter(result => result.status === "fulfilled" && result.value).length,
    failed: results.filter(result => result.status === "rejected").length,
  };
}

const runtime = globalThis as typeof globalThis & { shortlistCampaignTimer?: ReturnType<typeof setInterval> };
export function startCampaignWorker() {
  if (!gmailConfigured || runtime.shortlistCampaignTimer) return;
  runtime.shortlistCampaignTimer = setInterval(() => {
    void checkCampaigns().catch(() => console.error("Shortlist campaign check could not finish."));
  }, 60_000);
  runtime.shortlistCampaignTimer.unref();
}
