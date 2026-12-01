import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const clientId = process.env.GMAIL_CLIENT_ID || "";
const clientSecret = process.env.GMAIL_CLIENT_SECRET || "";
const redirectUri = process.env.GMAIL_REDIRECT_URI?.trim() ?? "";
const callbackPath = "/api/campaigns/gmail/callback";

function parseCallbackUrl(value: string) {
  try {
    const url = new URL(value);
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (url.protocol !== "https:" && !(local && url.protocol === "http:")) return null;
    if (url.pathname !== callbackPath || url.username || url.password || url.search || url.hash) return null;
    return url;
  } catch { return null; }
}

export const gmailCallback = parseCallbackUrl(redirectUri);
const secret = process.env.SHORTLIST_MAIL_SECRET || process.env.NEON_AUTH_COOKIE_SECRET || "";
export const gmailConfigured = Boolean(clientId && clientSecret && gmailCallback && secret.length >= 32);
export const pushTopic = process.env.GMAIL_PUBSUB_TOPIC || "";
export const scopes = ["https://www.googleapis.com/auth/gmail.send", "https://www.googleapis.com/auth/gmail.readonly"];

function key() {
  if (!gmailConfigured) throw new Error("Gmail OAuth is not configured.");
  return createHash("sha256").update("shortlist:gmail:v1").update(secret).digest();
}

export function seal(value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64url");
}

export function unseal(value: string) {
  const bytes = Buffer.from(value, "base64url");
  const decipher = createDecipheriv("aes-256-gcm", key(), bytes.subarray(0, 12));
  decipher.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString("utf8");
}

export function oauthRequest(state: string, verifier: string) {
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return "https://accounts.google.com/o/oauth2/v2/auth?" + new URLSearchParams({
    client_id: clientId, redirect_uri: redirectUri, response_type: "code", access_type: "offline",
    prompt: "select_account consent", scope: scopes.join(" "), state, code_challenge: challenge, code_challenge_method: "S256",
  });
}

async function token(params: Record<string, string>) {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, ...params }),
    cache: "no-store", signal: AbortSignal.timeout(8000),
  });
  const result = await response.json();
  if (!response.ok || typeof result.access_token !== "string") throw new Error("Gmail authorization failed. Reconnect Gmail to continue.");
  return result as { access_token: string; refresh_token?: string; scope?: string };
}

export function exchangeCode(code: string, verifier: string) {
  return token({ code, code_verifier: verifier, redirect_uri: redirectUri, grant_type: "authorization_code" });
}

export async function gmailAccess(refreshSecret: string) {
  return (await token({ refresh_token: unseal(refreshSecret), grant_type: "refresh_token" })).access_token;
}

export class GmailError extends Error {
  constructor(readonly status: number) { super("Gmail returned HTTP " + status + "."); }
}

export async function gmail<T>(access: string, path: string, data?: object): Promise<T> {
  const response = await fetch("https://gmail.googleapis.com/gmail/v1/users/me" + path, {
    method: data ? "POST" : "GET",
    headers: { Authorization: "Bearer " + access, ...(data ? { "Content-Type": "application/json" } : {}) },
    body: data ? JSON.stringify(data) : undefined,
    signal: AbortSignal.timeout(8000), cache: "no-store",
  });
  if (!response.ok) throw new GmailError(response.status);
  return response.json() as Promise<T>;
}

export type GmailMessage = { id: string; threadId: string; labelIds?: string[]; payload?: { headers?: { name: string; value: string }[] } };
export function messageHeader(message: GmailMessage, name: string) {
  return message.payload?.headers?.find(header => header.name.toLowerCase() === name.toLowerCase())?.value ?? "";
}

export async function getThread(access: string, id: string) {
  const query = new URLSearchParams({ format: "metadata" });
  query.append("metadataHeaders", "From");
  query.append("metadataHeaders", "Message-ID");
  const data = await gmail<{ messages?: GmailMessage[] }>(access, "/threads/" + encodeURIComponent(id) + "?" + query);
  return data.messages ?? [];
}

export function replied(messages: GmailMessage[], sender: string) {
  return messages.some(message => {
    if (message.labelIds?.includes("SENT") || message.labelIds?.includes("DRAFT")) return false;
    const header = messageHeader(message, "From").trim().toLowerCase();
    const address = (header.match(/<([^>]+)>$/)?.[1] || header).trim();
    return !address || address !== sender.trim().toLowerCase();
  });
}

function wrapBase64(text: string) {
  return text.match(/.{1,76}/g)?.join("\r\n") ?? "";
}

export function rawEmail(values: {
  from: string; to: string; subject: string; text: string; id: string; previous?: string;
  attachment?: { filename: string; base64: string };
}) {
  const eol = "\r\n";
  const encodedSubject = Array.from(values.subject.matchAll(/[\s\S]{1,10}/gu), part =>
    "=?UTF-8?B?" + Buffer.from(part[0]).toString("base64") + "?=").join(eol + " ");
  const headers = [
    "From: " + values.from.replace(/[\r\n]/g, ""), "To: " + values.to.replace(/[\r\n]/g, ""),
    "Subject: " + encodedSubject, "Message-ID: " + values.id, "MIME-Version: 1.0",
  ];
  if (values.previous && /^<[^<>\s]+>$/.test(values.previous)) {
    headers.push("In-Reply-To: " + values.previous, "References: " + values.previous);
  }
  const textPart = ["Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64", "",
    wrapBase64(Buffer.from(values.text.replace(/\r?\n/g, eol)).toString("base64"))];
  if (!values.attachment) return Buffer.from([...headers, ...textPart].join(eol)).toString("base64url");

  const boundary = "shortlist-" + randomBytes(18).toString("hex");
  const filename = values.attachment.filename.replace(/[^A-Za-z0-9._ -]/g, "_").slice(0, 100) || "Resume.pdf";
  return Buffer.from([
    ...headers, 'Content-Type: multipart/mixed; boundary="' + boundary + '"', "",
    "--" + boundary, ...textPart, "--" + boundary,
    'Content-Type: application/pdf; name="' + filename + '"',
    'Content-Disposition: attachment; filename="' + filename + '"',
    "Content-Transfer-Encoding: base64", "", wrapBase64(values.attachment.base64), "--" + boundary + "--", "",
  ].join(eol)).toString("base64url");
}

export async function beginWatch(access: string) {
  const result = await gmail<{ expiration: string }>(access, "/watch", { topicName: pushTopic });
  return new Date(Number(result.expiration)).toISOString();
}
