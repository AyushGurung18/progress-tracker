import { cleanEmail, leadFieldLimits, leadStages } from "./outreach";
import type { Lead } from "./outreach";
import { referralStages } from "./referrals";
import type { Referral } from "./referrals";

export const stages = [
  "Saved", "Applied", "Screening", "Interview", "Offer", "Accepted", "Rejected", "Withdrawn",
] as const;

export const actionTypes = ["Follow-up", "Interview", "Deadline"] as const;

export type Stage = typeof stages[number];
export type ActionType = typeof actionTypes[number];

export type Application = {
  id: string;
  company: string;
  role: string;
  stage: Stage;
  appliedOn: string;
  location: string;
  url: string;
  notes: string;
  updatedAt: string;
};

export type FollowUp = {
  id: string;
  applicationId: string;
  type: ActionType;
  title: string;
  date: string;
  time: string;
  completed: boolean;
};

export type Profile = { name: string; targetRole: string; weeklyGoal: number };

export type Workspace = {
  version: 1;
  profile: Profile;
  applications: Application[];
  followUps: FollowUp[];
  leads: Lead[];
  referrals: Referral[];
};

export const storageKey = "shortlist.workspace.v1";
export const storageEvent = "shortlist:workspace";

export function emptyWorkspace(): Workspace {
  return {
    version: 1,
    profile: { name: "", targetRole: "Software Development Engineer", weeklyGoal: 5 },
    applications: [],
    followUps: [],
    leads: [],
    referrals: [],
  };
}

export function dateKey(date: Date = new Date()) {
  const year = String(date.getFullYear()).padStart(4, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return [year, month, day].join("-");
}

function asDate(key: string) {
  return new Date(key + "T12:00:00");
}

export function offsetDate(key: string, days: number) {
  const date = asDate(key);
  date.setDate(date.getDate() + days);
  return dateKey(date);
}

export function weekStart(key: string) {
  return offsetDate(key, -((asDate(key).getDay() + 6) % 7));
}

export function displayDate(key: string, options: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }) {
  return new Intl.DateTimeFormat("en", options).format(asDate(key));
}

export function displayTime(time: string) {
  const [hours, minutes] = time.split(":").map(Number);
  return new Intl.DateTimeFormat("en", { hour: "numeric", minute: "2-digit" })
    .format(new Date(2000, 0, 1, hours, minutes));
}

export function safeUrl(value: string) {
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}

export function requiresAppliedDate(stage: Stage) {
  return stage !== "Saved" && stage !== "Rejected" && stage !== "Withdrawn";
}

function isDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && dateKey(asDate(value)) === value;
}

function isText(value: unknown, limit: number): value is string {
  return typeof value === "string" && value.length <= limit;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isApplication(value: unknown): value is Application {
  if (!isObject(value)) return false;
  const { id, company, role, stage, appliedOn, location, url, notes, updatedAt } = value;
  return isText(id, 128) && Boolean(id) &&
    isText(company, 120) && Boolean(company.trim()) && isText(role, 120) && Boolean(role.trim()) &&
    stages.some(option => option === stage) && typeof appliedOn === "string" &&
    (appliedOn ? isDate(appliedOn) : !requiresAppliedDate(stage as Stage)) &&
    isText(location, 120) && isText(url, 2048) && (url === "" || Boolean(safeUrl(url))) &&
    isText(notes, 6000) && isText(updatedAt, 32) && Number.isFinite(Date.parse(updatedAt));
}

function isFollowUp(value: unknown): value is FollowUp {
  if (!isObject(value)) return false;
  const { id, applicationId, type, title, date, time, completed } = value;
  return isText(id, 128) && Boolean(id) && isText(applicationId, 128) &&
    actionTypes.some(option => option === type) &&
    isText(title, 160) && Boolean(title.trim()) && typeof date === "string" && isDate(date) &&
    typeof time === "string" && (time === "" || /^([01]\d|2[0-3]):[0-5]\d$/.test(time)) &&
    typeof completed === "boolean";
}

function isLead(value: unknown): value is Lead {
  if (!isObject(value) || !isText(value.id, 128) || !value.id) return false;
  return leadStages.some(stage => stage === value.stage) &&
    Object.entries(leadFieldLimits).every(([key, limit]) => isText(value[key], limit)) &&
    Boolean(cleanEmail(String(value.email))) &&
    (!value.contactedOn || isDate(String(value.contactedOn))) &&
    (!value.followUpOn || isDate(String(value.followUpOn)));
}

function isReferral(value: unknown): value is Referral {
  if (!isObject(value)) return false;
  const { id, company, role, url, location, name, source, message, stage, updatedAt } = value;
  return isText(id, 2048) && Boolean(id) && isText(company, 120) && Boolean(company.trim())
    && isText(role, 160) && isText(url, 2048) && (!url || Boolean(safeUrl(url)))
    && (location === undefined || isText(location, 350)) && isText(name, 120)
    && isText(source, 2048) && (!source || Boolean(safeUrl(source))) && isText(message, 6000)
    && referralStages.some(option => option === stage) && isText(updatedAt, 32) && Number.isFinite(Date.parse(updatedAt));
}

export function parseWorkspace(raw: string): Workspace | null {
  try {
    const data: unknown = JSON.parse(raw);
    if (!isObject(data) || data.version !== 1) return null;
    const { profile, applications, followUps, leads = [], referrals = [] } = data;
    if (!isObject(profile) || !isText(profile.name, 80) || !isText(profile.targetRole, 120) ||
      typeof profile.weeklyGoal !== "number" || !Number.isInteger(profile.weeklyGoal) ||
      profile.weeklyGoal < 1 || profile.weeklyGoal > 100 ||
      !Array.isArray(applications) || !applications.every(isApplication) ||
      !Array.isArray(followUps) || !followUps.every(isFollowUp) ||
      !Array.isArray(leads) || !leads.every(isLead) || !Array.isArray(referrals) || !referrals.every(isReferral)
      || new Set(referrals.map(referral => referral.id)).size !== referrals.length) return null;
    const applicationIds = new Set(applications.map(app => app.id));
    const actionIds = new Set(followUps.map(action => action.id));
    if (new Set(leads.map(lead => lead.id)).size !== leads.length ||
      new Set(leads.map(lead => cleanEmail(lead.email))).size !== leads.length) return null;
    if (applicationIds.size !== applications.length || actionIds.size !== followUps.length ||
      followUps.some(action => !applicationIds.has(action.applicationId))) return null;
    return {
      version: 1,
      profile: { name: profile.name, targetRole: profile.targetRole, weeklyGoal: profile.weeklyGoal },
      applications,
      followUps,
      leads,
      referrals,
    };
  } catch {
    return null;
  }
}

export function sampleWorkspace(today: string): Workspace {
  const entries: [string, string, Stage, number | null, string, string][] = [
    ["Linear", "Full-stack Engineer", "Interview", -1, "Remote", "Prepare two examples of improvements to internal tools."],
    ["Vercel", "Software Engineer, DX", "Screening", -2, "Remote", "Review developer tooling projects before the recruiter call."],
    ["Razorpay", "Backend Engineer", "Applied", -3, "Bengaluru", "Application submitted through the company careers page."],
    ["Supabase", "Software Engineer", "Applied", -4, "Remote", ""],
    ["Postman", "Software Development Engineer", "Offer", -5, "Bengaluru", "Review the written offer and prepare questions."],
    ["Hugging Face", "Applied AI Engineer", "Saved", null, "Remote", ""],
    ["Atlassian", "Product Engineer", "Rejected", -6, "Remote", ""],
    ["Notion", "Software Engineer, Infrastructure", "Applied", -6, "Remote", ""],
  ];

  const applications = entries.map(([company, role, stage, days, location, notes], index): Application => ({
    id: "sample-" + index,
    company, role, stage, location, notes,
    url: "",
    appliedOn: days === null ? "" : offsetDate(today, days),
    updatedAt: offsetDate(today, index === 0 ? 0 : -index) + "T09:00:00.000Z",
  }));

  const followUps: FollowUp[] = [
    { id: "demo-interview", applicationId: "sample-0", title: "Technical interview", type: "Interview", date: today, time: "11:00", completed: false },
    { id: "demo-follow-up", applicationId: "sample-1", title: "Follow up with recruiter", type: "Follow-up", date: offsetDate(today, -2), time: "", completed: false },
    { id: "demo-deadline", applicationId: "sample-4", title: "Offer response due", type: "Deadline", date: offsetDate(today, 5), time: "", completed: false },
  ];

  return { ...emptyWorkspace(), applications, followUps };
}
