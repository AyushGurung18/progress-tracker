import { getJobFeed } from "../../../lib/job-boards";
import { matchesJob, parseJobFilters } from "../../../lib/job-search";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const filters = parseJobFilters({ roles: params.get("roles") ?? "", locations: params.get("locations") ?? "" });
  if (!filters) return Response.json({ error: "Keep each filter under 400 characters." }, { status: 400 });
  const feed = await getJobFeed();
  return Response.json({
    ...feed,
    jobs: feed.jobs.filter(job => matchesJob(job, filters)),
  }, { headers: { "Cache-Control": "no-store" } });
}
