import type { BoardSource } from "./collection-sources";

export type RemoteStatus = "" | "india" | "restricted" | "unknown";
export type Market = "" | "india" | "abroad";
export type FeedVacancy = {
  title: string; company: string; location: string; url: string; date: string;
  published: boolean; market: Market; remoteStatus: RemoteStatus; sponsorship: boolean;
};
type FeedScan = { rows: FeedVacancy[]; complete: boolean; detail?: string };

class FeedError extends Error {
  constructor(readonly status: number) { super("Board returned HTTP " + status); }
}

async function readFeed<T>(url: URL, token?: string) {
  const response = await fetch(url, {
    headers: { Accept: "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
    signal: AbortSignal.timeout(12000), cache: "no-store",
  });
  if (!response.ok) throw new FeedError(response.status);
  const body = await response.text();
  if (body.length > 20_000_000) throw new Error("Board response exceeded the size limit");
  return JSON.parse(body) as T;
}

function sourceLink(raw: string, host: string) {
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && url.hostname === host && !url.username && !url.password ? url.href : "";
  } catch { return ""; }
}

function isoDate(seconds: number) {
  return Number.isFinite(seconds) && seconds > 0 && seconds < 10_000_000_000
    ? new Date(seconds * 1000).toISOString() : "";
}

type HimalayasRow = {
  title: string; companyName: string; locationRestrictions: string[]; timezoneRestrictions: number[];
  pubDate: number; expiryDate: number; applicationLink: string;
};
type HimalayasPage = { jobs: HimalayasRow[]; totalCount: number };

async function himalayas(): Promise<FeedScan> {
  const rows: FeedVacancy[] = [];
  const key = process.env.HIMALAYAS_API_KEY;
  const maxPages = key ? 80 : 30;
  const age = Date.now() - 30 * 86400_000;
  for (let page = 1; page <= maxPages; page++) {
    const url = new URL("https://himalayas.app/jobs/api/search");
    url.search = new URLSearchParams({ country: "IN", timezone: "5.5", sort: "recent", page: String(page) }).toString();
    let data: HimalayasPage;
    try { data = await readFeed<HimalayasPage>(url, key); }
    catch (error) {
      if (page > 1 && error instanceof FeedError && error.status === 429) {
        return { rows, complete: false, detail: "Public API rate limit reached after " + (page - 1) + " pages." };
      }
      throw error;
    }
    if (!Array.isArray(data.jobs) || typeof data.totalCount !== "number") throw new Error("Board did not return a vacancy list");
    for (const job of data.jobs) {
      const countries = job.locationRestrictions;
      const timezones = job.timezoneRestrictions;
      if (!Array.isArray(countries) || !Array.isArray(timezones) || (countries.length && !countries.includes("India"))
        || (timezones.length && !timezones.includes(5.5)) || job.expiryDate * 1000 <= Date.now()
        || job.pubDate * 1000 < age) continue;
      const link = sourceLink(job.applicationLink, "himalayas.app");
      if (!link) continue;
      rows.push({
        title: job.title, company: job.companyName, url: link, date: isoDate(job.pubDate), published: false,
        location: countries.length ? "Remote · India eligible" : "Remote · Worldwide",
        market: "", remoteStatus: "india", sponsorship: false,
      });
    }
    if (!data.jobs.length || page * 20 >= data.totalCount || data.jobs.every(job => job.pubDate * 1000 < age)) {
      return { rows, complete: true };
    }
    if (!key) await new Promise(resolve => setTimeout(resolve, 550));
    else await new Promise(resolve => setTimeout(resolve, 1050));
  }
  return { rows, complete: false, detail: "Checked the first " + maxPages + " India-eligible pages." };
}

type ArbeitnowPage = {
  data: { title: string; company_name: string; url: string; location: string; remote: boolean; created_at: number }[];
  links: { next: string | null };
};

async function arbeitnow(source: BoardSource): Promise<FeedScan> {
  const uk = source.slug === "uk";
  const host = uk ? "www.arbeitnow.co.uk" : "www.arbeitnow.com";
  const marketName = uk ? "United Kingdom" : "Germany / Europe";
  const rows: FeedVacancy[] = [];
  const maxPages = 10;
  const age = Date.now() - 30 * 86400_000;
  for (let page = 1; page <= maxPages; page++) {
    const url = new URL("https://" + host + "/api/job-board-api");
    url.search = new URLSearchParams({ visa_sponsorship: "true", page: String(page) }).toString();
    const data = await readFeed<ArbeitnowPage>(url);
    if (!Array.isArray(data.data) || !data.links) throw new Error("Board did not return a vacancy list");
    for (const job of data.data) {
      const link = sourceLink(job.url, host);
      if (!link || job.created_at * 1000 < age) continue;
      rows.push({
        title: job.title, company: job.company_name, url: link, date: isoDate(job.created_at), published: false,
        location: [job.location, marketName, job.remote ? "Remote" : ""].filter(Boolean).join(" · "),
        market: "abroad", remoteStatus: job.remote ? "unknown" : "", sponsorship: true,
      });
    }
    if (!data.links.next || !data.data.length || data.data.every(job => job.created_at * 1000 < age)) {
      return { rows, complete: true };
    }
    await new Promise(resolve => setTimeout(resolve, 750));
  }
  return { rows, complete: false, detail: "Checked the first " + maxPages + " sponsorship pages." };
}

type RemoteOkRow = { position?: string; company: string; location: string; url: string; epoch: number };
async function remoteOk(): Promise<FeedScan> {
  const data = await readFeed<RemoteOkRow[]>(new URL("https://remoteok.com/api"));
  if (!Array.isArray(data)) throw new Error("Board did not return a vacancy list");
  const rows: FeedVacancy[] = [];
  const age = Date.now() - 30 * 86400_000;
  for (const job of data) {
    if (!job.position || job.epoch * 1000 < age) continue;
    const link = sourceLink(job.url, "remoteok.com");
    if (!link) continue;
    const location = typeof job.location === "string" ? job.location.trim() : "";
    const fromIndia = /^(worldwide|anywhere(?: in the world)?|global)$/i.test(location)
      || location.split(/[;,/]/).some(place => /^india$/i.test(place.trim()));
    rows.push({
      title: job.position, company: job.company, url: link, date: isoDate(job.epoch), published: true,
      location: location ? "Remote · " + location : "Remote · Location eligibility unspecified",
      market: "", remoteStatus: fromIndia ? "india" : location ? "restricted" : "unknown", sponsorship: false,
    });
  }
  return { rows, complete: true };
}

export function collectFeed(source: BoardSource) {
  if (source.provider === "himalayas") return himalayas();
  if (source.provider === "arbeitnow") return arbeitnow(source);
  return remoteOk();
}
