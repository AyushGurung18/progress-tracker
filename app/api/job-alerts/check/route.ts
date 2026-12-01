import { checkAlerts, matchesSecret } from "../../../../lib/job-alerts";
import { alertsConfigured } from "../../../../lib/job-alert-store";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET || "";
  if (!matchesSecret(request.headers.get("authorization") ?? "", secret ? "Bearer " + secret : "")) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!alertsConfigured) return Response.json({ error: "Alert service is unavailable" }, { status: 503 });
  try {
    const result = await checkAlerts();
    return Response.json(result, { status: "unavailable" in result ? 503 : 200 });
  } catch {
    return Response.json({ error: "Could not complete the alert check" }, { status: 503 });
  }
}
