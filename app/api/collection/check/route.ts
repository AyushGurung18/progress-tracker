import { advanceCollection } from "../../../../lib/collection-store";
import { matchesSecret } from "../../../../lib/job-alerts";

export const maxDuration = 45;
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !matchesSecret(request.headers.get("authorization") ?? "", "Bearer " + secret)) {
    return Response.json({ error: "Unauthorized." }, { status: 401 });
  }
  try { return Response.json(await advanceCollection()); }
  catch { return Response.json({ error: "Collection batch could not finish." }, { status: 503 }); }
}
