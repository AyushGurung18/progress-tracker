import { createRemoteJWKSet, jwtVerify } from "jose";
import { checkMailboxReplies } from "../../../../lib/campaign-worker";
import { database } from "../../../../lib/database";
import { gmailAccess } from "../../../../lib/gmail";
export const maxDuration = 30;

const jwks = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

export async function POST(request: Request) {
  const expected = process.env.GMAIL_PUBSUB_SERVICE_ACCOUNT;
  const audience = process.env.GMAIL_PUBSUB_AUDIENCE;
  const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!expected || !audience || !token) return new Response(null, { status: 401 });
  try {
    const { payload } = await jwtVerify(token, jwks, { audience, issuer: ["https://accounts.google.com", "accounts.google.com"] });
    if (payload.email !== expected || payload.email_verified !== true) return new Response(null, { status: 401 });
  } catch { return new Response(null, { status: 401 }); }

  let address: string;
  try {
    const body = await request.json();
    const data = body.message?.data;
    if (typeof data !== "string" || data.length > 4096) return new Response(null, { status: 204 });
    address = JSON.parse(Buffer.from(data, "base64").toString("utf8")).emailAddress;
    if (typeof address !== "string" || address.length > 254) return new Response(null, { status: 204 });
  } catch { return new Response(null, { status: 204 }); }

  try {
    const sql = database();
    const rows = await sql`SELECT user_id, address, refresh_secret FROM shortlist.outreach_mailboxes WHERE address = ${address.toLowerCase()}`;
    const checks = await Promise.all(rows.map(async row => checkMailboxReplies(row.user_id, await gmailAccess(row.refresh_secret), row.address)));
    return new Response(null, { status: checks.some(Boolean) ? 503 : 204 });
  } catch { return new Response(null, { status: 503 }); }
}
