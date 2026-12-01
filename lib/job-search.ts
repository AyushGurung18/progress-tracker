export type JobFilters = { roles: string; locations: string };
export type Job = {
  id: string;
  company: string;
  title: string;
  location: string;
  url: string;
  date: string;
  dateLabel: "Published" | "Updated";
  board: string;
  locationSearch: string;
};
export type BoardStatus = { id: string; company: string; available: boolean };
export type Feed = { jobs: Job[]; checkedAt: string; boards: BoardStatus[] };

export const defaultJobFilters: JobFilters = {
  roles: "software engineer, software developer, software development engineer, full stack, fullstack, backend engineer, platform engineer, AI engineer, Python developer, SDE",
  locations: "India, Bengaluru, Bangalore, Hyderabad, Chennai, Pune, Mumbai, Gurugram, Gurgaon, Noida, Delhi, Remote APAC, Worldwide, Anywhere",
};
export const refreshMs = 5 * 60 * 1000;

export function parseJobFilters(value: unknown): JobFilters | null {
  if (!value || typeof value !== "object") return null;
  const { roles, locations } = value as Partial<JobFilters>;
  if (typeof roles !== "string" || roles.length > 400 || typeof locations !== "string" || locations.length > 400) return null;
  return { roles: roles.trim(), locations: locations.trim() };
}

function normalize(text: string) {
  return " " + text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() + " ";
}

function matches(text: string, filters: string) {
  const terms = filters.split(",").map(normalize).filter(term => term.trim());
  const normalizedText = normalize(text);
  return terms.length === 0 || terms.some(term => normalizedText.includes(term));
}

export function matchesJob(job: Job, filters: JobFilters) {
  return matches(job.title, filters.roles) && matches(job.locationSearch, filters.locations);
}
