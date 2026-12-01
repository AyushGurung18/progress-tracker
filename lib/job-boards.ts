import type { BoardStatus, Feed, Job } from "./job-search";

type Source = { company: string; slug: string; provider: "ashby" | "greenhouse" };
type Json = Record<string, unknown>;

const sources: Source[] = [
  { company: "GitLab", slug: "gitlab", provider: "greenhouse" },
  { company: "Stripe", slug: "stripe", provider: "greenhouse" },
  { company: "Fivetran", slug: "fivetran", provider: "greenhouse" },
  { company: "MongoDB", slug: "mongodb", provider: "greenhouse" },
  { company: "Elastic", slug: "elastic", provider: "greenhouse" },
  { company: "Groww", slug: "groww", provider: "greenhouse" },
  { company: "Cloudflare", slug: "cloudflare", provider: "greenhouse" },
  { company: "Notion", slug: "notion", provider: "ashby" },
  { company: "Supabase", slug: "supabase", provider: "ashby" },
  { company: "Linear", slug: "linear", provider: "ashby" },
  { company: "Replit", slug: "replit", provider: "ashby" },
];

function object(value: unknown): Json {
  return value && typeof value === "object" ? value as Json : {};
}
function string(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}
function httpsUrl(value: unknown) {
  try {
    const url = new URL(string(value));
    return url.protocol === "https:" && !url.username && !url.password ? url.href : "";
  } catch {
    return "";
  }
}

export function normalizeJob(value: unknown, source: Source, board: string): Job | null {
  const row = object(value);
  const ashby = source.provider === "ashby";
  if (ashby && row.isListed === false) return null;
  const url = httpsUrl(ashby ? row.jobUrl : row.absolute_url);
  const title = string(row.title).slice(0, 120);
  if (!url || !title || url.length > 2048) return null;
  const id = ashby ? new URL(url).pathname : String(row.id ?? "");
  if (!id || id.length > 210) return null;

  const location = (ashby ? string(row.location) : string(object(row.location).name)).slice(0, 120);
  const secondary = Array.isArray(row.secondaryLocations)
    ? row.secondaryLocations.map(item => string(object(item).location)).filter(Boolean)
    : [];
  const address = object(object(row.address).postalAddress);
  const otherLocations = [address.addressCountry, address.addressLocality, address.addressRegion].map(string);
  const rawDate = string(ashby ? row.publishedAt : row.updated_at);
  const timestamp = Date.parse(rawDate);

  return {
    id: board + ":" + id,
    company: source.company,
    title,
    location: [location, ...secondary].filter(Boolean).join(" · ").slice(0, 120),
    url,
    date: Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : "",
    dateLabel: ashby ? "Published" : "Updated",
    board,
    locationSearch: [location, ...secondary, ...otherLocations, row.isRemote ? "Remote" : "", string(row.workplaceType)].join(" "),
  };
}

async function readBoard(source: Source): Promise<{ status: BoardStatus; jobs: Job[] }> {
  const { provider, slug, company } = source;
  const id = provider + ":" + slug;
  const url = provider === "ashby"
    ? "https://api.ashbyhq.com/posting-api/job-board/" + slug
    : "https://boards-api.greenhouse.io/v1/boards/" + slug + "/jobs";

  try {
    const response = await fetch(url, {
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(7500),
    });
    if (!response.ok) throw new Error("Board unavailable");
    const rows = object(await response.json()).jobs;
    if (!Array.isArray(rows)) throw new Error("Invalid board response");
    const jobs = rows.map(row => normalizeJob(row, source, id)).filter((job): job is Job => job !== null);
    if (rows.length && !jobs.length && rows.some(row => object(row).isListed !== false)) throw new Error("Invalid listings");
    return { status: { id, company, available: true }, jobs };
  } catch {
    return { status: { id, company, available: false }, jobs: [] };
  }
}

type Cache = { value?: Feed; pending?: Promise<Feed>; expires?: number };
const runtime = globalThis as typeof globalThis & { shortlistFeed?: Cache };
const cache = runtime.shortlistFeed ??= {};

export async function getJobFeed(): Promise<Feed> {
  if (cache.value && (cache.expires ?? 0) > Date.now()) return cache.value;
  if (cache.pending) return cache.pending;

  cache.pending = Promise.all(sources.map(readBoard)).then(results => {
    const boards = results.map(result => result.status);
    const unique = new Map(results.flatMap(result => result.jobs).map(job => [job.id, job]));
    const jobs = [...unique.values()].sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
    const feed = { jobs, boards, checkedAt: new Date().toISOString() };
    cache.value = feed;
    cache.expires = Date.now() + (boards.every(board => board.available) ? 60_000 : 15_000);
    return feed;
  }).finally(() => { cache.pending = undefined; });
  return cache.pending;
}
