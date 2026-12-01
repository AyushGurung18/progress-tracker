import { database } from "../../../../lib/database";
import { signedInUser } from "../../../../lib/neon-auth";

export async function GET(request: Request) {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const user = await signedInUser();
    if (!user) return Response.json({ error: "Sign in to see your outreach progress." }, { status: 401, headers });
    const search = new URL(request.url).searchParams;
    const pageIndex = Math.max(0, Math.min(5000, Number.parseInt(search.get("page") ?? "0", 10) || 0));
    const group = search.get("group") ?? "all";
    const sql = database();
    const [groups, rows] = await sql.transaction([
      sql`SELECT state, sent_count, count(*)::int AS total FROM shortlist.outreach_campaigns
        WHERE user_id=${user.id} GROUP BY state,sent_count`,
      sql`SELECT id, state, sent_count, next_at, detail, draft->>'company' AS company,
        draft->>'role' AS role, draft->>'email' AS email
        FROM shortlist.outreach_campaigns WHERE user_id=${user.id} AND (
          ${group}='all' OR (${group}='ongoing' AND state IN ('draft','active'))
          OR (${group}='done' AND state IN ('done','stopped','interview','replied'))
          OR (${group}='review' AND state='review'))
        ORDER BY updated_at DESC,id DESC LIMIT 25 OFFSET ${pageIndex * 24}`,
    ]);
    return Response.json({ groups, rows: rows.slice(0,24), more: rows.length > 24 }, { headers });
  } catch { return Response.json({ error: "Could not load outreach progress." }, { status: 503, headers }); }
}
