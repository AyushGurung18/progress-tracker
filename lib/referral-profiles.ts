import Papa from "papaparse";

export type ReferralProfile = {
  name: string; title: string; company: string; location: string; profile_url: string;
};
export const profilesPerUpload = 1000;

export function employerKey(company: string) {
  return company.normalize("NFKC").toLowerCase().replace(/[.,]/g, "").trim()
    .replace(/\s+(?:(?:private|pvt)\s+)?(?:limited|ltd|incorporated|inc|llc|llp)$/, "")
    .replace(/\s+/g, " ");
}

export function profileUrl(input: string) {
  try {
    const link = new URL(input.match(/^https?:\/\//i) ? input : "https://" + input);
    const path = link.pathname.match(/^\/in\/([\w%.-]+)\/?$/i);
    if (!path || !/^(?:[a-z]{2,3}\.|www\.)?linkedin\.com$/i.test(link.hostname)
        || link.username || link.password || link.port || !["https:", "http:"].includes(link.protocol)) return "";
    return "https://www.linkedin.com/in/" + path[1].toLowerCase();
  } catch {
    return "";
  }
}

export function parseProfile(value: unknown): ReferralProfile | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const get = (field: string, max: number) => typeof row[field] === "string" ? row[field].trim().slice(0, max) : "";
  const result = {
    name: get("name", 120), title: get("title", 160), company: get("company", 240),
    location: get("location", 200), profile_url: profileUrl(get("profile_url", 300)),
  };
  return result.name && result.title && employerKey(result.company) && result.profile_url ? result : null;
}

export function parseProfileCsv(raw: string) {
  const { data } = Papa.parse<Record<string, string>>(raw, {
    header: true,
    transformHeader: header => header.replace(/^\uFEFF/, "").trim().toLowerCase(),
    skipEmptyLines: "greedy",
  });
  const profiles = new Map<string, ReferralProfile>();
  let skipped = 0;
  for (const row of data) {
    const result = parseProfile({
      name: row.name || [row["first name"], row["last name"]].filter(Boolean).join(" "),
      title: row.title || row["job title"],
      company: row["company name"] || row.company || row.organization,
      location: row.location || [row.city, row.state, row.country].filter(Boolean).join(", "),
      profile_url: row["person linkedin url"] || row["linkedin url"] || row.profile_url || row.linkedin_url || row.linkedin,
    });
    if (!result || profiles.has(result.profile_url)) skipped++;
    else profiles.set(result.profile_url, result);
  }
  return { profiles: [...profiles.values()], skipped };
}
