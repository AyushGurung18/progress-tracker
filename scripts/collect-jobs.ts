import { advanceCollection, collectionStatus, queueCollection } from "../lib/collection-store";

async function main() {
  await queueCollection(process.argv.includes("--curated"), process.argv.includes("--ncr"), process.argv.includes("--expanded"));
  while (true) {
    const next = await advanceCollection();
    const { runs, totals } = await collectionStatus();
    const run = runs[0];
    if (run) console.log(JSON.stringify({ complete: run.done, failed: run.failed, total: run.total, ...totals }));
    if (!next.active) return;
    if (!next.processed) await new Promise(resolve => setTimeout(resolve, 2000));
  }
}

void main().catch(error => {
  console.error("Catalog collection failed:", error instanceof Error ? error.message : "unknown error");
  process.exitCode = 1;
});
