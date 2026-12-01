import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { signedInUser } from "../../../../../lib/neon-auth";
import { database } from "../../../../../lib/database";
import { beginWatch, exchangeCode, gmail, gmailConfigured, oauthRequest, pushTopic, redirectUri, scopes, seal, unseal } from "../../../../../lib/gmail";

const cookieName = "shortlist_gmail_oauth";
type Context = { params: Promise<{ action: string }> };

export async function GET(request: NextRequest, context: Context) {
  const { action } = await context.params;
  const user = await signedInUser();
  if (!user || !gmailConfigured) return Response.json({ error: "Sign in and configure Gmail OAuth first." }, { status: user ? 503 : 401 });
  const callback = new URL(redirectUri);
  if (callback.origin !== request.nextUrl.origin) return Response.json({ error: "Use the configured Gmail redirect origin." }, { status: 400 });
  const path = "/api/campaigns/gmail";

  if (action === "connect") {
    const state = randomBytes(32).toString("base64url");
    const verifier = randomBytes(40).toString("base64url");
    const response = NextResponse.redirect(oauthRequest(state, verifier));
    response.cookies.set(cookieName, seal(JSON.stringify({ user: user.id, state, verifier, expires: Date.now() + 600_000 })),
      { path, httpOnly: true, sameSite: "lax", secure: callback.protocol === "https:", maxAge: 600 });
    return response;
  }
  if (action !== "callback") return Response.json({}, { status: 404 });

  let status = "error";
  try {
    const code = request.nextUrl.searchParams.get("code");
    const stored = request.cookies.get(cookieName)?.value;
    if (!code || !stored) throw new Error("Missing OAuth state");
    const session = JSON.parse(unseal(stored));
    if (session.user !== user.id || session.expires < Date.now() || session.state !== request.nextUrl.searchParams.get("state")) {
      throw new Error("Invalid OAuth state");
    }
    const token = await exchangeCode(code, session.verifier);
    const approved = new Set(token.scope?.split(/\s+/));
    if (!token.refresh_token || !scopes.every(scope => approved.has(scope))) throw new Error("Gmail permissions were not granted");
    const profile = await gmail<{ emailAddress: string }>(token.access_token, "/profile");
    if (!profile.emailAddress) throw new Error("Missing mailbox");
    const address = profile.emailAddress.toLowerCase();
    const sql = database();
    const [row] = await sql`INSERT INTO shortlist.outreach_mailboxes (user_id, address, refresh_secret)
      VALUES (${user.id}, ${address}, ${seal(token.refresh_token)})
      ON CONFLICT (user_id) DO UPDATE SET refresh_secret = EXCLUDED.refresh_secret
      WHERE shortlist.outreach_mailboxes.address = EXCLUDED.address AND
        (shortlist.outreach_mailboxes.lease_until IS NULL OR shortlist.outreach_mailboxes.lease_until < now()) RETURNING address`;
    status = row ? "connected" : "mailbox-conflict";
    if (row && pushTopic) {
      try {
        const expires = await beginWatch(token.access_token);
        await sql`UPDATE shortlist.outreach_mailboxes SET watch_until = ${expires}::timestamptz WHERE user_id = ${user.id}`;
      } catch { /* Scheduled checks remain available. */ }
    }
  } catch { status = "error"; }

  const response = NextResponse.redirect(new URL("/?gmail=" + status + "#campaigns", callback.origin));
  response.cookies.set(cookieName, "", { path, maxAge: 0 });
  return response;
}
