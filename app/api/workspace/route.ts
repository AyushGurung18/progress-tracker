import { database } from "../../../lib/database";
import { signedInUser } from "../../../lib/neon-auth";
import { parseWorkspace } from "../../../lib/tracker";

const headers = { "Cache-Control": "private, no-store" };
function json(value: unknown, status = 200) {
  return Response.json(value, { status, headers });
}

export async function GET() {
  try {
    const user = await signedInUser();
    if (!user) return json({ error: "Sign in to access a cloud workspace." }, 401);
    const sql = database();
    const [row] = await sql`SELECT revision, workspace FROM shortlist.workspaces WHERE user_id = ${user.id}`;
    return json(row ?? { revision: 0, workspace: null });
  } catch {
    return json({ error: "Could not load your workspace." }, 503);
  }
}

export async function PUT(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return json({ error: "Invalid origin." }, 403);
  try {
    const user = await signedInUser();
    if (!user) return json({ error: "Sign in to save a cloud workspace." }, 401);

    const raw = await request.text();
    if (Buffer.byteLength(raw) > 4_000_000) return json({ error: "The workspace is too large." }, 413);
    let body: { revision: number; workspace: unknown };
    try {
      body = JSON.parse(raw);
    } catch {
      return json({ error: "Invalid JSON." }, 400);
    }
    const workspace = body && parseWorkspace(JSON.stringify(body.workspace));
    if (!workspace || !Number.isInteger(body.revision) || body.revision < 0 || body.revision >= 2147483647) {
      return json({ error: "Invalid workspace." }, 400);
    }

    const sql = database();
    const data = JSON.stringify(workspace);
    const [saved] = body.revision === 0
      ? await sql`INSERT INTO shortlist.workspaces (user_id, workspace) VALUES (${user.id}, ${data}::jsonb)
          ON CONFLICT (user_id) DO NOTHING RETURNING revision, workspace`
      : await sql`UPDATE shortlist.workspaces SET workspace = ${data}::jsonb, revision = revision + 1, updated_at = now()
          WHERE user_id = ${user.id} AND revision = ${body.revision} RETURNING revision, workspace`;
    return saved ? json(saved) : json({ error: "The workspace changed. Refresh and retry." }, 409);
  } catch {
    return json({ error: "Could not save your workspace." }, 503);
  }
}
