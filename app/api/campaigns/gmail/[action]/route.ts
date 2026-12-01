import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { signedInUser } from "../../../../../lib/neon-auth";
import { database } from "../../../../../lib/database";
import { beginWatch, exchangeCode, gmail, gmailCallback, gmailConfigured, oauthRequest, pushTopic, scopes, seal, unseal } from "../../../../../lib/gmail";

export const maxDuration = 30;
const cookieName = "shortlist_gmail_oauth";
const cookiePath = "/api/campaigns/gmail";
type Context = { params: Promise<{ action: string }> };

export async function GET(request: NextRequest, context: Context) {
  const { action } = await context.params;
  if (action !== "connect" && action !== "callback") return Response.json({}, { status: 404 });
  if (!gmailConfigured || !gmailCallback) return Response.json({ error: "Gmail OAuth is not configured." }, { status: 503 });
  const callback = gmailCallback;
  if (callback.origin !== request.nextUrl.origin) return Response.json({ error: "Open Campaigns at " + callback.origin + " to connect Gmail." }, { status: 400 });
  const user = await signedInUser();
  if (!user && action === "connect") return Response.json({ error: "Sign in to Shortlist before connecting Gmail." }, { status: 401 });

  if (action === "connect" && user) {
    const state = randomBytes(32).toString("base64url");
    const verifier = randomBytes(40).toString("base64url");
    const response = NextResponse.redirect(oauthRequest(state, verifier));
    response.cookies.set(cookieName, seal(JSON.stringify({ user: user.id, state, verifier, expires: Date.now() + 600_000 })),
      { path: cookiePath, httpOnly: true, sameSite: "lax", secure: callback.protocol === "https:", maxAge: 600 });
    return response;
  }
  function back(status: string) {
    const response = NextResponse.redirect(new URL("/?gmail=" + status + "#campaigns", callback.origin));
    response.cookies.set(cookieName, "", { path: cookiePath, maxAge: 0 });
    return response;
  }

  if (!user) return back("session");
  let status = "error";
  try {
    const stored = request.cookies.get(cookieName)?.value;
    if (!stored) return back("expired");
    const session = JSON.parse(unseal(stored));
    if (session.user !== user.id || session.expires < Date.now() || session.state !== request.nextUrl.searchParams.get("state")) {
      return back("expired");
    }
    if (request.nextUrl.searchParams.get("error") === "access_denied") return back("cancelled");
    const code = request.nextUrl.searchParams.get("code");
    if (!code) return back("error");
    const token = await exchangeCode(code, session.verifier);
    const approved = new Set(token.scope?.split(/\s+/));
    if (!scopes.every(scope => approved.has(scope))) return back("permissions");
    if (!token.refresh_token) return back("error");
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
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "23505") status = "mailbox-in-use";
  }
  return back(status);
}
