import { after } from "next/server";
import { advanceCollection, collectionStatus, getActiveRun, queueCollection } from "../../../lib/collection-store";
import { database } from "../../../lib/database";
import { registerSources } from "../../../lib/collection-registry";
import { signedInUser } from "../../../lib/neon-auth";

export const maxDuration = 300;
const headers = { "Cache-Control": "no-store" };

function scheduleScan(id: string) {
  if (process.env.VERCEL !== "1") return;
  after(async () => {
    const stopAt = Date.now() + 180_000;
    try {
      do {
        const batch = await advanceCollection(id);
        if (!batch.active || batch.processed === 0) break;
      } while (Date.now() < stopAt);
    } catch {
      console.error("Shortlist collection run did not finish.");
    }
  });
}

export async function GET(request: Request) {
  const selected = new URL(request.url).searchParams.get("run") ?? "";
  try { return Response.json(await collectionStatus(selected), { headers }); }
  catch { return Response.json({ error: "Collection progress is unavailable." }, { status: 503, headers }); }
}

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return Response.json({ error: "Invalid origin." }, { status: 403 });
  try {
    if (!await signedInUser()) return Response.json({ error: "Sign in to start a run." }, { status: 401 });
    if (request.headers.get("content-type")?.includes("application/json")) {
      const raw = await request.text();
      if (raw.length > 230_000) return Response.json({ error: "The source list is too large." }, { status: 400, headers });
      const input = JSON.parse(raw) as { sources?: unknown };
      if (typeof input.sources !== "string") return Response.json({ error: "Paste a source list." }, { status: 400, headers });
      try {
        return Response.json({ ready: await registerSources(input.sources) }, { headers });
      } catch (err) {
        const validation = err instanceof Error && /^(Line |Enter )/.test(err.message);
        return Response.json({ error: validation ? err.message : "Could not save those boards." }, { status: validation ? 400 : 503, headers });
      }
    }
    const active = await getActiveRun();
    if (active) {
      scheduleScan(active);
      return Response.json({ id: active, ongoing: true }, { headers });
    }
    const sql = database();
    const [recent] = await sql`SELECT id FROM shortlist.collection_runs WHERE created_at > now()-interval '5 minutes'
      ORDER BY created_at DESC LIMIT 1`;
    if (recent) return Response.json({ error: "The boards were checked recently. Wait five minutes between runs." }, { status: 429, headers });
    const scope = new URL(request.url).searchParams.get("scope");
    const id = await queueCollection(false, scope === "ncr", scope === "expanded");
    if (!id) return Response.json({ error: "Could not start a scan. Refresh to see the latest run." }, { status: 503, headers });
    scheduleScan(id);
    return Response.json({ id, ongoing: true }, { status: 202, headers });
  } catch { return Response.json({ error: "Could not queue the collection." }, { status: 503, headers }); }
}
