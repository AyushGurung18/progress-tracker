type Provider = "Greenhouse" | "Ashby" | "Lever" | "SmartRecruiters";
type Posting = { provider: Provider; endpoint: string; id: string };
type Verdict = { state: "open" | "closed" | "unknown"; title?: string };
type Json = Record<string, unknown>;

function object(value: unknown): Json {
  return value && typeof value === "object" ? value as Json : {};
}

function posting(address: string): Posting | null {
  let url: URL;
  try { url = new URL(address); } catch { return null; }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  const [board, second, third, fourth, ...rest] = url.pathname.split("/").filter(Boolean);
  if (!board || !/^[\w.-]+$/.test(board) || board === "." || board === ".." || rest.length) return null;

  if (/^(?:job-)?boards(?:\.eu)?\.greenhouse\.io$/.test(url.hostname) && second === "jobs" && /^\d+$/.test(third ?? "")) {
    const region = url.hostname.includes(".eu.") ? ".eu" : "";
    return { provider: "Greenhouse", id: third, endpoint: "https://boards-api" + region + ".greenhouse.io/v1/boards/" + board + "/jobs/" + third };
  }
  if (url.hostname === "jobs.ashbyhq.com" && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(second ?? "") && !fourth) {
    return { provider: "Ashby", id: second, endpoint: "https://api.ashbyhq.com/posting-api/job-board/" + board };
  }
  if (/^jobs(?:\.eu)?\.lever\.co$/.test(url.hostname) && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(second ?? "") && !fourth) {
    const region = url.hostname.includes(".eu.") ? ".eu" : "";
    return { provider: "Lever", id: second, endpoint: "https://api" + region + ".lever.co/v0/postings/" + board + "/" + second + "?mode=json" };
  }
  const id = second?.match(/^(\d+)(?:-|$)/)?.[1];
  if (url.hostname === "jobs.smartrecruiters.com" && id && !third) {
    return { provider: "SmartRecruiters", id, endpoint: "https://api.smartrecruiters.com/v1/companies/" + board + "/postings/" + id };
  }
  return null;
}

function normalizedTitle(title: string) {
  return title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

async function verify(target: Posting, read: typeof fetch): Promise<Map<string, Verdict>> {
  const verdicts = new Map<string, Verdict>();
  try {
    const response = await read(target.endpoint, {
      signal: AbortSignal.timeout(4500), redirect: "error", cache: "no-store", headers: { Accept: "application/json" },
    });
    if (!response.ok) {
      // A board-wide 404 is not evidence that each posting has closed.
      if (target.provider !== "Ashby" && response.status === 410) verdicts.set(target.id, { state: "closed" });
      if (target.provider !== "Ashby" && response.status === 404) {
        const error = object(await response.json());
        const detail = [error.message, error.error, error.code].filter(value => typeof value === "string").join(" ");
        if (/\b(?:job|posting)\b.*(?:not found|no longer|unavailable)|(?:job|posting)[_-]not[_-]found/i.test(detail)) {
          verdicts.set(target.id, { state: "closed" });
        }
      }
      return verdicts;
    }
    const data = object(await response.json());
    if (target.provider === "Ashby") {
      const entries = Array.isArray(data.jobs) ? data.jobs : [];
      for (const value of entries) {
        const entry = object(value);
        if (typeof entry.jobUrl !== "string" || typeof entry.title !== "string") continue;
        const row = posting(entry.jobUrl);
        if (row?.endpoint === target.endpoint) verdicts.set(row.id, { state: "open", title: entry.title });
      }
      return verdicts;
    }
    const title = target.provider === "Lever" ? data.text : target.provider === "SmartRecruiters" ? data.name : data.title;
    if (String(data.id ?? "") !== target.id || typeof title !== "string" || !title.trim()) return verdicts;
    const deadline = typeof data.application_deadline === "string" ? Date.parse(data.application_deadline) : NaN;
    verdicts.set(target.id, deadline < Date.now() ? { state: "closed" } : { state: "open", title });
  } catch {
    // Timeouts, access errors and unexpected bodies are inconclusive.
  }
  return verdicts;
}

export async function checkQueuedPostings<T extends { url: string; role: string }>(rows: T[], read = fetch) {
  const byEndpoint = new Map<string, Posting>();
  const links = rows.map(row => {
    const target = posting(row.url);
    if (target) byEndpoint.set(target.endpoint, target);
    return target;
  });
  const results = new Map<string, Map<string, Verdict>>();
  const targets = [...byEndpoint.values()];
  for (let start = 0; start < targets.length; start += 18) {
    await Promise.all(targets.slice(start, start + 18).map(async target => {
      results.set(target.endpoint, await verify(target, read));
    }));
  }
  return rows.map((row, index) => {
    const target = links[index];
    if (!target) return { ...row, stage: null, detail: "Employer posting needs a manual check." };
    const outcome = results.get(target.endpoint)?.get(target.id);
    if (!outcome || outcome.state === "unknown") return { ...row, stage: null, detail: target.provider + " could not verify this posting." };
    if (outcome.state === "closed") return { ...row, stage: "Closed" as const, detail: target.provider + " reports the posting is unavailable or its application deadline has passed." };
    if (outcome.title && normalizedTitle(outcome.title) !== normalizedTitle(row.role)) {
      return { ...row, stage: "Needs input" as const, detail: "Employer board lists a different title: " + outcome.title.slice(0, 180) + ". Review the posting before applying." };
    }
    return { ...row, stage: "Ready" as const, detail: "Active posting verified on " + target.provider + ". Check employer requirements before applying." };
  });
}
