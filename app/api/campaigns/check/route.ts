import { checkCampaigns } from "../../../../lib/campaign-worker";
import { matchesSecret } from "../../../../lib/job-alerts";
export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !matchesSecret(request.headers.get("authorization") ?? "", "Bearer " + secret)) {
    return Response.json({ error: "Unauthorized." }, { status: 401 });
  }
  try {
    return Response.json(await checkCampaigns());
  } catch {
    return Response.json({ error: "The campaign check did not finish." }, { status: 503 });
  }
}
