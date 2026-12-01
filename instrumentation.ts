export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.VERCEL !== "1") {
    const [{ startLocalAlerts }, { startCampaignWorker }, { startLocalCollection }] = await Promise.all([
      import("./lib/job-alerts"), import("./lib/campaign-worker"), import("./lib/collection-store"),
    ]);
    startLocalAlerts();
    startCampaignWorker();
    startLocalCollection();
  }
}
