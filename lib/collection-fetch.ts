import { load } from "cheerio";
import { createHash } from "node:crypto";
import { normalizeJob } from "./job-boards";
import { defaultJobFilters, matchesJob } from "./job-search";
import type { Job } from "./job-search";
import { boardKey, curatedSources } from "./collection-sources";
import type { BoardSource } from "./collection-sources";
import { cleanEmail } from "./outreach";
import { publicPage } from "./vacancy-import";
import { collectFeed } from "./collection-feeds";
import type { Market, RemoteStatus } from "./collection-feeds";

type Hint = Record<string, unknown>;
export type CollectedJob = { id: string; company: string; title: string; location: string; url: string;
  source_date: string | null; date_label: string; matched: boolean; email: string;
  market: Market; remote_status: RemoteStatus; visa_sponsorship: boolean };
type BoardScan = { jobs: CollectedJob[]; complete?: boolean; detail?: string };

const outreachAddress = /^(?:careers?|jobs?|(?:india[-._])?recruit(?:ment|ing)?|hr|hiring|talent(?:[-._]acquisition)?|apply)(?:[._-][a-z0-9]+)*$/i;

function publishedEmail(content: string) {
  if (!/@/.test(content)) return "";
  // Greenhouse may provide the description as entity-encoded HTML.
  const once = /&(?:lt|gt|amp);/.test(content) ? load(content).root().text() : content;
  const plain = load(once).root().text().replace(/\s+/g, " ");
  for (const candidate of plain.matchAll(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi)) {
    const email = cleanEmail(candidate[0]);
    const around = plain.slice(Math.max(0, candidate.index - 130), candidate.index + email.length + 90);
    if (!email || !outreachAddress.test(email.split("@")[0])) continue;
    if (/accommodat|disabilit|accessibility|privacy|reasonable adjustment|legal|fraud|beware|scam|phishing/i.test(around)) continue;
    if (/\b(?:send|email|submit|apply)\b/i.test(around) && /r[eé]sum[eé]|\bcv\b|apply by email|send (?:us )?your application/i.test(around)) {
      return email;
    }
  }
  return "";
}

function collected(job: Job, email = ""): CollectedJob {
  const url = new URL(job.url);
  url.hash = "";
  for (const key of [...url.searchParams.keys()]) {
    if (key.startsWith("utm_") || ["gh_src", "ref", "source"].includes(key)) url.searchParams.delete(key);
  }
  url.searchParams.sort();
  return {
    id: createHash("sha256").update(url.href).digest("hex"),
    company: job.company, title: job.title, location: job.location, url: url.href,
    source_date: job.date || null, date_label: job.date ? job.dateLabel : "Seen",
    matched: matchesJob(job, defaultJobFilters), email,
    market: "", remote_status: "", visa_sponsorship: false,
  };
}

function asObject(value: unknown): Hint {
  return value && typeof value === "object" ? value as Hint : {};
}

async function curated(source: BoardSource) {
  const item = curatedSources.find(row => row.slug === source.slug);
  if (!item) throw new Error("Curated listing is missing");
  const html = await publicPage(item.url);
  const markup = html.toLowerCase().replace(/&amp;/g, "&");
  if (/position has been filled|no longer accepting applications/.test(markup)) return [];
  if (!markup.includes(item.email)) throw new Error("Published address could not be reconfirmed");
  const title = load(html).root().text().replace(/\s+/g, " ").toLowerCase();
  if (!title.includes(item.title.toLowerCase())) throw new Error("The vacancy could not be reconfirmed");
  return [collected({
    id: boardKey(source), board: boardKey(source), company: item.company, title: item.title,
    location: item.location, locationSearch: item.location, date: "", dateLabel: "Updated", url: item.url,
  }, item.email)];
}

async function collectSmartRecruiters(source: BoardSource) {
  const pageSize = 100;
  const jobs = new Map<string, CollectedJob>();
  for (let offset = 0; offset < 5000; offset += pageSize) {
    const params = new URLSearchParams({ country: "in", limit: String(pageSize), offset: String(offset) });
    const address = "https://api.smartrecruiters.com/v1/companies/" + source.slug + "/postings?" + params;
    let page: unknown;
    try { page = await fetchBoard(address); }
    catch (error) {
      if (!(error instanceof Error) || error.message !== "Board returned HTTP 404") throw error;
      await new Promise(resolve => setTimeout(resolve, 2500));
      page = await fetchBoard(address);
    }
    const response = asObject(page);
    if (!Array.isArray(response.content) || typeof response.totalFound !== "number") throw new Error("Board did not return a vacancy list");
    for (const item of response.content) {
      const record = asObject(item);
      const id = String(record.id ?? "");
      const location = asObject(record.location);
      if (!/^\d+$/.test(id) || typeof record.name !== "string") continue;
      const name = typeof location.fullLocation === "string" && location.fullLocation ? location.fullLocation : String(location.city ?? "");
      const job = normalizeJob({
        id, title: record.name, absolute_url: "https://jobs.smartrecruiters.com/" + source.slug + "/" + id,
        updated_at: record.releasedDate, location: { name },
      }, { ...source, provider: "greenhouse" }, boardKey(source));
      if (!job) continue;
      job.dateLabel = "Published";
      if (location.remote === true) {
        job.location = (job.location ? job.location + " · " : "") + "Remote";
        job.locationSearch += " Remote";
      }
      jobs.set(job.id, { ...collected(job), market: "india" });
    }
    if (offset + pageSize >= response.totalFound) return [...jobs.values()];
    if (!response.content.length) throw new Error("Board did not return a vacancy list");
  }
  throw new Error("Board response exceeded the pagination limit");
}

function endpoint(source: BoardSource) {
  if (source.provider === "ashby") return "https://api.ashbyhq.com/posting-api/job-board/" + source.slug;
  if (source.provider === "lever") return "https://api.lever.co/v0/postings/" + source.slug + "?mode=json";
  return "https://boards-api.greenhouse.io/v1/boards/" + source.slug + "/jobs?content=true";
}

async function fetchBoard(address: string) {
  const response = await fetch(address, { signal: AbortSignal.timeout(12000), cache: "no-store", headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error("Board returned HTTP " + response.status);
  const body = await response.text();
  if (body.length > 20_000_000) throw new Error("Board response exceeded the size limit");
  return JSON.parse(body) as unknown;
}

export async function collectBoard(source: BoardSource): Promise<BoardScan> {
  if (source.provider === "curated") return { jobs: await curated(source) };
  if (source.provider === "smartrecruiters") return { jobs: await collectSmartRecruiters(source) };
  if (source.provider === "himalayas" || source.provider === "arbeitnow" || source.provider === "remoteok") {
    const result = await collectFeed(source);
    const jobs = new Map<string, CollectedJob>();
    for (const row of result.rows) {
      const job = normalizeJob({
        id: "feed", title: row.title, absolute_url: row.url, location: { name: row.location }, updated_at: row.date,
      }, { ...source, company: row.company, provider: "greenhouse" }, boardKey(source));
      if (!job || !job.company) continue;
      job.dateLabel = row.published ? "Published" : "Updated";
      const listing = { ...collected(job), market: row.market, remote_status: row.remoteStatus, visa_sponsorship: row.sponsorship };
      jobs.set(listing.id, listing);
    }
    if (result.rows.length && !jobs.size) throw new Error("No valid vacancies in the response");
    return { jobs: [...jobs.values()], complete: result.complete, detail: result.detail };
  }
  const provider = source.provider === "ashby" ? "ashby" : "greenhouse";
  const response = await fetchBoard(endpoint(source));
  const list = Array.isArray(response) ? response : asObject(response).jobs;
  if (!Array.isArray(list)) throw new Error("Board did not return a vacancy list");
  const results = new Map<string, CollectedJob>();
  for (const item of list) {
    const row = asObject(item);
    const categories = asObject(row.categories);
    const raw = source.provider === "lever" ? {
      title: row.text, id: row.id, absolute_url: row.hostedUrl,
      location: { name: Array.isArray(categories.allLocations) && categories.allLocations.length ? categories.allLocations.join(", ") : categories.location },
    } : row;
    const published = source.provider === "greenhouse" && typeof row.first_published === "string"
      && Number.isFinite(Date.parse(row.first_published));
    const record = published ? { ...raw, updated_at: row.first_published } : raw;
    const position = normalizeJob(record, { ...source, provider }, boardKey(source));
    if (!position) continue;
    if (published) position.dateLabel = "Published";
    if ((row.workplaceType === "Remote" || row.workplaceType === "remote" || row.isRemote === true) && !/\bremote\b/i.test(position.location)) {
      position.location = "Remote" + (position.location ? " · " + position.location : "");
    }
    const content = row.descriptionPlain ?? row.descriptionHtml ?? row.description ?? row.content ?? "";
    const email = typeof content === "string" ? publishedEmail(content) : "";
    const job = collected(position, email);
    const country = row.country ?? asObject(asObject(row.address).postalAddress).addressCountry;
    if (typeof country === "string") {
      if (/^(in|ind|india)$/i.test(country)) job.market = "india";
      else if (/^[a-z]{2}$/i.test(country)) job.market = "abroad";
    }
    results.set(job.id, job);
  }
  if (list.length && !results.size && list.some(row => asObject(row).isListed !== false)) throw new Error("No valid vacancies in the response");
  return { jobs: [...results.values()] };
}
