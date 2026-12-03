# Shortlist

A personal job tracker and outreach tool. Discover vacancies, review hiring contacts and résumé matches, then schedule a targeted Gmail sequence.

## Run locally

Use Node.js 24. Run `npm ci` and `npm run dev`, then open [http://localhost:3000](http://localhost:3000).

Run `neon deploy` in the linked project to pull branch variables. Keep a stable `NEON_AUTH_COOKIE_SECRET` of at least 32 characters. Apply the SQL files with:

```sh
node --env-file=.env.local scripts/migrate.mjs
```

The app uses `DATABASE_URL` for queries and `DATABASE_URL_UNPOOLED` for migrations. Sign in to save campaigns and résumés. **Settings → Copy browser data to Neon** imports browser applications, follow-ups, and contacts.

## Personal outreach

1. Open **Campaigns → Manage résumés and snippets**. Upload a master PDF and any role-specific versions. Add a factual pitch and HTTPS portfolio link for each role type you use.
2. Use **Add vacancy** to extract a job URL or pasted description. Review the extracted fields. Career sites that require sign-in or JavaScript can be added by pasting the description. Saved applications also offer **Prepare outreach**.
3. Add a hiring contact, choose the company’s IANA time zone, and confirm the email address. The contact picker can reuse **Contacts** saved through CSV or manual entry. **Find on LinkedIn** opens a scoped search using the company name.
4. Generate and edit the three messages. Choose the résumé attachment and use **Review sequence** before scheduling. The app picks the matching role PDF, with the master PDF as a fallback.

Set `HUNTER_API_KEY` for mailbox verification. Without it the app checks the email domain’s MX records and labels guesses unverified. Enable a model in Neon AI Gateway for AI hooks, or set `SHORTLIST_AI_BASE_URL` (an OpenAI-compatible API base), `SHORTLIST_AI_KEY`, and `SHORTLIST_AI_MODEL`. Local drafting still uses your résumé and snippets. AI generation sends the relevant résumé and job text to the configured model only after you choose it.

## Gmail and follow-ups

Enable the Gmail API in Google Cloud and create a **Web application** OAuth client. For a new Google Cloud project used by one mailbox owner, [Google's Personal mode setup](https://support.google.com/cloud/answer/15544987) lets that account authorize Gmail without the seven-day test token expiry. Register the exact callback URI for the app origin. Local development uses `http://localhost:3000/api/campaigns/gmail/callback`. Production uses `https://progress-tracker-eight-rose.vercel.app/api/campaigns/gmail/callback`.

Store the following as server environment variables and restart or redeploy the app.

- `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REDIRECT_URI`
- `SHORTLIST_MAIL_SECRET`, a stable 32+ character secret for encrypting Gmail refresh tokens. When omitted, the app derives a separate encryption key from `NEON_AUTH_COOKIE_SECRET`.
- `SHORTLIST_SENDER_TIMEZONE` for the 25-email daily cap. The default is `Asia/Kolkata`.

Open **Campaigns → Connect Gmail** and approve Gmail sending and read-only access. Shortlist reads campaign thread headers for reply checks and send reconciliation. **Check Gmail** verifies the linked mailbox and checks tracked threads for replies. A sequence sends three plain-text messages on days 1, 4, and 9, counting from the first send. The worker uses an 8:30–9:30 AM company-local window, waits a random four to nine minutes after each send, and reserves at most one send per company and local calendar day. Follow-ups stay in the same thread and stop when an inbound message is detected. Uncertain sends pause for review.

The local or self-hosted server checks campaigns every minute. For a hosted deployment, set `CRON_SECRET` and schedule `GET /api/campaigns/check` every minute with `Authorization: Bearer <CRON_SECRET>`. Vercel Hobby requires an external scheduler for minute-level delivery. For push-triggered reply checks, configure an authenticated Google Pub/Sub push subscription to `POST /api/campaigns/push` and set `GMAIL_PUBSUB_TOPIC`, `GMAIL_PUBSUB_SERVICE_ACCOUNT`, and `GMAIL_PUBSUB_AUDIENCE`. Use the Gmail API's supported topic permissions and push JWT authentication. See [Gmail push notifications](https://developers.google.com/workspace/gmail/api/guides/push) and [Pub/Sub push authentication](https://docs.cloud.google.com/pubsub/docs/authenticate-push-subscriptions).

## Job alerts and hosting

**Find jobs** checks selected public Greenhouse and Ashby career boards. Enable browser alerts to receive new matches after enrollment. The local server checks every five minutes, and the open job feed also refreshes every five minutes.

On Vercel, provide the server variables, register your deployed origin in Neon Auth, and schedule `GET /api/job-alerts/check` every five minutes using `CRON_SECRET`. Configure a scheduler that supports the desired frequency.


## Vacancy collection

Open **Collection** to browse Delhi NCR, all India, remote roles open to India, and overseas jobs. The overseas view starts with postings flagged for sponsorship by the source feed. **Hiring contacts** links to public hiring posts and application inboxes, with draft introductions. **Referrals** lists reviewed referral routes. Use **Prepare referral** from a vacancy, lead or application to find public employees and hiring posts, edit an introduction and save the contact source and stage. Referrals persist with your workspace. **Collection runs** shows source stages and results. **My outreach progress** shows each campaign’s stage, sent count, and next scheduled action.

**Add career boards** accepts up to 1,000 company and board URL pairs per submission. Supported boards are Greenhouse, Ashby, Lever, and SmartRecruiters. **Run scan** queues the active registry. Greenhouse, Ashby, and Lever sources that return HTTP 404 are disabled for later scans and can be re-enabled by adding their board again. A successful recheck updates the catalog and closes vacancies the board removed.

For a one-off run or to resume a queued run from the terminal:

```sh
node --env-file=.env.local --import tsx scripts/collect-jobs.ts
```

A running local server processes queued batches. On a hosted deployment, schedule `GET /api/collection/check` with `Authorization: Bearer <CRON_SECRET>` to process batches. The collector checks the published job data and employer application instructions. Email records identify published application addresses. Mailbox verification remains a separate action in the campaign.

For a bulk refresh, export job metadata from the latest [Open-Apply Jobs snapshot](https://huggingface.co/datasets/edwarddgao/open-apply-jobs). The exporter needs Python and DuckDB. Pass the snapshot date reported by the exporter to the importer.

```sh
python scripts/open-apply-snapshot.py vacancies.ndjson
node --env-file=.env.local --import tsx scripts/import-open-apply.ts vacancies.ndjson YYYY-MM-DD
```

The import keeps up to 200,000 unique posting links from the snapshot’s most recent 30 days, with NCR, India, India-eligible remote, and software roles first. It publishes the imported rows after the run finishes. Employer descriptions remain on the source sites.

To supplement the catalog with the public [Stapply snapshot](https://data.stapply.ai/), export using its published snapshot date. DuckDB can read the Parquet feed remotely. For a downloaded copy of the same snapshot, append `--parquet all.parquet`. The export keeps dated postings checked by the source within four days of the snapshot and prioritizes Delhi NCR and India before overseas technical roles. The import deduplicates against the existing catalog.

```bash
python scripts/stapply-snapshot.py stapply.ndjson 2026-12-02
node --env-file=.env.local --import tsx scripts/import-open-apply.ts stapply.ndjson 2026-12-02 stapply
```
