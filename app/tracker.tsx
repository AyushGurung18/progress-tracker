"use client";

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { ChangeEvent, FormEvent } from "react";
import {
  ArrowRight, BriefcaseBusiness, CalendarDays, Check, ChevronsUpDown, Download, FlaskConical,
  LayoutGrid, Plus, Search, Settings, Upload, UsersRound, Telescope, MailPlus, Database,
} from "lucide-react";
import {
  dateKey, displayDate, emptyWorkspace, parseWorkspace, sampleWorkspace, stages, storageEvent, storageKey,
} from "../lib/tracker";
import type { Application, FollowUp, Profile, Workspace } from "../lib/tracker";
import { ApplicationForm, ExampleDetails, FollowUpForm, Modal } from "./forms";
import type { SaveApplication, SaveFollowUp } from "./forms";
import { ActionRow, ApplicationTable, EmptyState, Overview, VacancyOverview } from "./overview";
import { AccountDialog, authClient } from "./account";
import { useCloudWorkspace } from "./cloud-workspace";
import { Jobs } from "./jobs";
import { Campaigns } from "./campaigns";
import { Collection } from "./collection";
import { ReferralEditor } from "./referrals";
import { auditedReferrals, reviewedDrafts } from "../lib/referral-audit";
import { referralTarget } from "../lib/referrals";
import type { Referral, ReferralTarget } from "../lib/referrals";
import { LeadEditor, Leads, OutreachDraft } from "./leads";
import { cleanEmail } from "../lib/outreach";
import type { Lead, LeadFields } from "../lib/outreach";
import type { Job } from "../lib/job-search";

const screens = [
  { id: "overview", label: "Overview", icon: LayoutGrid },
  { id: "applications", label: "Applications", icon: BriefcaseBusiness },
  { id: "follow-ups", label: "Follow-ups", icon: CalendarDays },
  { id: "jobs", label: "Find jobs", icon: Telescope },
  { id: "collection", label: "Collection", icon: Database },
  { id: "leads", label: "Contacts", icon: UsersRound },
  { id: "campaigns", label: "Campaigns", icon: MailPlus },
  { id: "settings", label: "Settings", icon: Settings },
] as const;

type Screen = typeof screens[number]["id"];
type Editor =
  | { type: "referral"; target: ReferralTarget; lead?: Lead }
  | { type: "application"; application?: Application }
  | { type: "follow-up"; action?: FollowUp; applicationId?: string }
  | { type: "example"; application?: Application; action?: FollowUp }
  | { type: "lead"; lead?: Lead }
  | { type: "draft"; lead: Lead }
  | { type: "account" }
  | { type: "goal" };

function subscribeWorkspace(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(storageEvent, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(storageEvent, listener);
  };
}

function readWorkspace() {
  try {
    return window.localStorage.getItem(storageKey) ?? "";
  } catch {
    return "";
  }
}

function subscribeDay(listener: () => void) {
  const timer = window.setInterval(listener, 60_000);
  window.addEventListener("focus", listener);
  return () => {
    window.clearInterval(timer);
    window.removeEventListener("focus", listener);
  };
}

function subscribeScreen(listener: () => void) {
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
}

function readScreen(): Screen {
  const hash = window.location.hash.slice(1);
  return screens.find(screen => screen.id === hash)?.id ?? "overview";
}

function Brand() {
  return (
    <a className="brand" href="#overview" aria-label="Shortlist overview" onClick={() => window.scrollTo({ top: 0 })}>
      <span className="brand-mark" aria-hidden="true"><span /><span /><span /></span>
      <span>shortlist<span className="brand-period">.</span></span>
    </a>
  );
}

function Profiles({ profile, demo, save, exportData, importData, account, signOut, copyLocal }: {
  profile: Profile;
  demo: boolean;
  save: (profile: Profile) => void;
  exportData: () => void;
  importData: (file: File) => Promise<void>;
  account: { name: string; email: string } | null;
  signOut: () => Promise<void>;
  copyLocal?: () => Promise<void>;
}) {
  const fileInput = useRef<HTMLInputElement>(null);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    save({
      name: String(fields.get("name")).trim(),
      targetRole: String(fields.get("role")).trim(),
      weeklyGoal: Number(fields.get("goal")),
    });
  }

  async function handleImport(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) await importData(file);
  }

  return (
    <div className="settings-grid">
      <section className="panel settings-panel">
        <header className="section-head"><div><h2>Search preferences</h2><p>Set your target role and weekly application goal.</p></div></header>
        <form onSubmit={submit} key={JSON.stringify(profile)}>
          <div className="form-body">
            <label>Display name<input name="name" maxLength={80} defaultValue={profile.name} placeholder="Your name" /></label>
            <label>Target role<input name="role" maxLength={120} defaultValue={profile.targetRole} /></label>
            <label>Applications per week<input name="goal" type="number" min={1} max={100} required defaultValue={profile.weeklyGoal} /></label>
          </div>
          <div className="settings-footer"><button className="button primary" type="submit">{demo ? "Start tracker with these settings" : "Save settings"}</button></div>
        </form>
      </section>
      <section className="panel settings-panel">
        <header className="section-head"><div><h2>Backups</h2><p>{account ? "Your applications, follow-ups, and leads are saved to your Neon account." : "Your applications, follow-ups, and leads are stored in this browser."} Download a backup to keep a copy.</p></div></header>
        <div className="backup-buttons">
          <button className="button secondary" disabled={demo} onClick={exportData}><Download size={17} /> Download backup</button>
          <button className="button secondary" onClick={() => fileInput.current?.click()}><Upload size={17} /> Import backup</button>
          <input ref={fileInput} type="file" accept=".json,application/json" hidden onChange={handleImport} />
          <p>Import adds missing entries and keeps your current records.</p>
          {copyLocal && <button className="button secondary" onClick={copyLocal}><Upload size={16} /> Copy browser data to Neon</button>}
        </div>
      </section>
      {account && <section className="panel settings-panel">
        <header className="section-head"><div><h2>Cloud account</h2><p>{account.email}</p></div></header>
        <div className="backup-buttons"><button className="button secondary" onClick={signOut}>Sign out</button></div>
      </section>}
    </div>
  );
}

function Applications({ applications, open, add }: {
  applications: Application[];
  open: (app: Application) => void;
  add: () => void;
}) {
  const [query, setQuery] = useState("");
  const [stage, setStage] = useState("");
  const keyword = query.trim().toLowerCase();
  const filtered = applications.filter(app => {
    const matches = [app.company, app.role, app.location, app.notes]
      .some(value => value.toLowerCase().includes(keyword));
    return matches && (!stage || app.stage === stage);
  });

  return (
    <section className="panel application-list" aria-label="Application list">
      <div className="table-toolbar">
        <label className="search-field"><Search size={17} /><span className="sr-only">Search applications</span><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search applications…" /></label>
        <select className="stage-filter" aria-label="Filter by stage" value={stage} onChange={event => setStage(event.target.value)}>
          <option value="">All stages</option>
          {stages.map(option => <option key={option}>{option}</option>)}
        </select>
        <span className="result-count">{filtered.length} {filtered.length === 1 ? "application" : "applications"}</span>
      </div>
      {filtered.length ? <ApplicationTable applications={filtered} open={open} /> : (
        applications.length ? (
          <EmptyState heading="No matching applications" detail="Try a different search term or stage." action={{
            label: "Clear filters", onClick: () => { setQuery(""); setStage(""); },
          }} />
        ) : <EmptyState heading="No applications yet" detail="Start with a role you’re interested in." action={{ label: "Add application", onClick: add }} />
      )}
    </section>
  );
}

function FollowUps({ pending, completed, applications, today, open, toggle, add, addApplication }: {
  pending: FollowUp[];
  completed: FollowUp[];
  applications: Application[];
  today: string;
  open: (action: FollowUp) => void;
  toggle?: (action: FollowUp) => void;
  add: () => void;
  addApplication: () => void;
}) {
  const due = pending.filter(action => action.date <= today);
  const future = pending.filter(action => action.date > today);
  const groups = [
    { name: "Due today or overdue", items: due },
    { name: "Upcoming", items: future },
    { name: "Completed", items: completed },
  ];

  if (!pending.length && !completed.length) {
    return (
      <section className="panel">
        <EmptyState heading="No follow-ups yet" detail="Schedule an interview, recruiter follow-up, or application deadline." action={
          applications.length ? { label: "Add follow-up", onClick: add } : { label: "Add application", onClick: addApplication }
        } />
      </section>
    );
  }

  return (
    <div className="follow-up-list">
      {groups.filter(group => group.items.length).map(group => (
        <section className="panel" key={group.name}>
          <header className="section-head"><h2>{group.name}</h2><span className="count-pill">{group.items.length}</span></header>
          {group.items.map(action => (
            <ActionRow key={action.id} action={action} today={today}
              application={applications.find(app => app.id === action.applicationId)}
              open={() => open(action)} toggle={toggle ? () => toggle(action) : undefined} />
          ))}
        </section>
      ))}
    </div>
  );
}

export default function Tracker({ cloudEnabled, account }: {
  cloudEnabled: boolean;
  account: { name: string; email: string } | null;
}) {
  const cloud = useCloudWorkspace(Boolean(account));
  const today = useSyncExternalStore(subscribeDay, dateKey, () => "");
  const raw = useSyncExternalStore(subscribeWorkspace, readWorkspace, () => "");
  const screen = useSyncExternalStore(subscribeScreen, readScreen, () => "overview" as Screen);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [campaignSeed, setCampaignSeed] = useState<Application | null>(null);
  const [campaignSeedEmail, setCampaignSeedEmail] = useState("");
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const local = useMemo(() => parseWorkspace(raw), [raw]);
  const saved = account ? cloud.row?.workspace ?? null : local;
  const ready = Boolean(today && (!account || cloud.row));
  const example = useMemo(() => today ? sampleWorkspace(today) : emptyWorkspace(), [today]);
  const demo = !saved && (account ? cloud.row?.revision === 0 : !raw);
  const workspace = saved ?? (demo ? example : emptyWorkspace());
  const { profile, applications, followUps, leads, referrals } = workspace;
  const recent = [...applications].sort((left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt));
  const ordered = [...followUps].sort((left, right) => (left.date + left.time).localeCompare(right.date + right.time));
  const pending = ordered.filter(action => !action.completed);
  const completed = ordered.filter(action => action.completed).reverse();
  const title = screens.find(item => item.id === screen)?.label ?? "Overview";
  const close = () => setEditor(null);
  const add = () => setEditor({ type: "application" });
  const addAction = () => setEditor({ type: "follow-up" });
  const addLead = () => setEditor({ type: "lead" });
  const signIn = () => setEditor({ type: "account" });

  function notify(text: string, error = false) {
    setNotice({ text, error });
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), error ? 8500 : 3800);
  }

  function navigate(next: Screen) {
    window.location.hash = next;
    window.scrollTo({ top: 0 });
  }

  function openReferral(target: ReferralTarget, lead?: Lead) {
    const audited = auditedReferrals.find(item => item.id === target.id);
    setEditor({ type: "referral", target: audited ?? target, lead });
  }

  async function saveReferral(draft: Referral) {
    return commit(current => ({
      ...current,
      referrals: [draft, ...current.referrals.filter(item => item.id !== draft.id)],
    }));
  }

  function saveReviewedReferrals() {
    const drafts = reviewedDrafts(name);
    return commit(current => {
      const existing = new Set(current.referrals.map(item => item.id));
      return { ...current, referrals: [...current.referrals, ...drafts.filter(item => !existing.has(item.id))] };
    });
  }

  function prepareCampaign(app: Application, email = "") {
    setCampaignSeed(app);
    setCampaignSeedEmail(email);
    close();
    navigate("campaigns");
  }

  async function commit(update: (current: Workspace) => Workspace | null, repair = false) {
    if (account) return cloud.commit(update);
    try {
      const stored = window.localStorage.getItem(storageKey);
      const current = stored ? parseWorkspace(stored) : null;
      if (stored && !current && !repair) return false;
      const next = update(current ?? emptyWorkspace());
      if (!next) return false;
      const serialized = JSON.stringify(next);
      if (!parseWorkspace(serialized)) return false;
      window.localStorage.setItem(storageKey, serialized);
      window.dispatchEvent(new Event(storageEvent));
      return true;
    } catch {
      return false;
    }
  }

  async function startTracker() {
    const ok = await commit(current => current);
    notify(ok ? "Your tracker is ready." : "Could not start the workspace.", !ok);
  }

  async function saveApplication(values: SaveApplication, id?: string) {
    const app = { ...values, id: id ?? crypto.randomUUID(), updatedAt: new Date().toISOString() };
    const ok = await commit(current => {
      if (id && !current.applications.some(entry => entry.id === id)) return null;
      return {
        ...current,
        applications: id ? current.applications.map(entry => entry.id === id ? app : entry) : [app, ...current.applications],
      };
    });
    if (ok) notify(id ? "Application updated." : "Application added.");
    return ok;
  }

  async function deleteApplication(id: string) {
    const ok = await commit(current => ({
      ...current,
      applications: current.applications.filter(app => app.id !== id),
      followUps: current.followUps.filter(action => action.applicationId !== id),
    }));
    if (ok) close();
    notify(ok ? "Application deleted." : "Couldn’t delete the application.", !ok);
  }

  async function saveAction(values: SaveFollowUp, id?: string) {
    const ok = await commit(current => {
      if (!current.applications.some(app => app.id === values.applicationId)) return null;
      const previous = current.followUps.find(action => action.id === id);
      if (id && !previous) return null;
      const followUp = { ...values, id: id ?? crypto.randomUUID(), completed: previous?.completed ?? false };
      return {
        ...current,
        followUps: id ? current.followUps.map(action => action.id === id ? followUp : action) : [...current.followUps, followUp],
      };
    });
    if (ok) notify(id ? "Follow-up updated." : "Follow-up scheduled.");
    return ok;
  }

  async function deleteAction(id: string) {
    const ok = await commit(current => ({ ...current, followUps: current.followUps.filter(action => action.id !== id) }));
    if (ok) close();
    notify(ok ? "Follow-up deleted." : "Couldn’t delete the follow-up.", !ok);
  }

  async function toggleAction(action: FollowUp) {
    const ok = await commit(current => current.followUps.some(entry => entry.id === action.id) ? {
      ...current,
      followUps: current.followUps.map(entry => entry.id === action.id ? { ...entry, completed: !action.completed } : entry),
    } : null);
    notify(ok ? (action.completed ? "Follow-up reopened." : "Follow-up completed.") : "Couldn’t update the follow-up.", !ok);
  }

  async function saveProfile(values: Partial<Profile>) {
    const ok = await commit(current => ({ ...current, profile: { ...current.profile, ...values } }));
    notify(ok ? "Settings saved." : "Couldn’t save settings.", !ok);
    return ok;
  }

  async function exportData() {
    const latest = account ? await cloud.read().then(row => row.workspace).catch(() => null) : parseWorkspace(readWorkspace());
    if (!latest) {
      notify("There’s no saved workspace to export.", true);
      return;
    }
    const blob = new Blob([JSON.stringify(latest, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "shortlist-backup-" + today + ".json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify("Backup downloaded.");
  }

  async function importData(file: File) {
    try {
      if (file.size > 5_000_000) {
        notify("This backup is too large to import.", true);
        return;
      }
      const incoming = parseWorkspace(await file.text());
      if (!incoming) {
        notify("Choose a valid Shortlist JSON backup.", true);
        return;
      }
      await importWorkspace(incoming);
    } catch {
      notify("Could not read that backup file.", true);
    }
  }

  async function importWorkspace(incoming: Workspace) {
      const wasEmpty = account ? cloud.row?.revision === 0 : !parseWorkspace(readWorkspace());
      const count = { applications: 0, followUps: 0, leads: 0, referrals: 0 };
      const ok = await commit(current => {
        const knownApps = new Set(current.applications.map(app => app.id));
        const knownActions = new Set(current.followUps.map(action => action.id));
        const knownLeads = new Set(current.leads.map(lead => lead.id));
        const knownEmails = new Set(current.leads.map(lead => cleanEmail(lead.email)));
        const newApps = incoming.applications.filter(app => !knownApps.has(app.id));
        const newActions = incoming.followUps.filter(action => !knownActions.has(action.id));
        const newLeads = incoming.leads.filter(lead => !knownLeads.has(lead.id) && !knownEmails.has(cleanEmail(lead.email)));
        const knownReferrals = new Set(current.referrals.map(referral => referral.id));
        const newReferrals = incoming.referrals.filter(referral => !knownReferrals.has(referral.id));
        count.referrals = newReferrals.length;
        count.leads = newLeads.length;
        count.applications = newApps.length;
        count.followUps = newActions.length;
        return {
          ...current,
          profile: wasEmpty && !current.applications.length && !current.leads.length ? incoming.profile : current.profile,
          applications: [...current.applications, ...newApps],
          followUps: [...current.followUps, ...newActions],
          leads: [...current.leads, ...newLeads],
          referrals: [...current.referrals, ...newReferrals],
        };
      }, true);
      const counts = [count.applications + (count.applications === 1 ? " application" : " applications"),
        count.followUps + (count.followUps === 1 ? " follow-up" : " follow-ups")];
      if (incoming.leads.length) counts.push(count.leads + (count.leads === 1 ? " lead" : " leads"));
      if (incoming.referrals.length) counts.push(count.referrals + (count.referrals === 1 ? " referral" : " referrals"));
      notify(ok ? "Imported " + counts.join(" and ") + "." : "Could not save the imported backup.", !ok);
  }

  async function saveLead(fields: LeadFields, id?: string) {
    const lead = { ...fields, id: id ?? crypto.randomUUID() };
    const ok = await commit(current => {
      if (id && !current.leads.some(entry => entry.id === id)) return null;
      if (current.leads.some(entry => entry.id !== id && cleanEmail(entry.email) === lead.email)) return null;
      return { ...current, leads: id ? current.leads.map(entry => entry.id === id ? lead : entry) : [lead, ...current.leads] };
    });
    if (ok) notify(id ? "Lead updated." : "Lead added.");
    return ok;
  }

  async function openHiringDraft(fields: LeadFields) {
    let selected: Lead = { ...fields, id: crypto.randomUUID() };
    let blocked = false;
    const ok = await commit(current => {
      const existing = current.leads.find(lead => cleanEmail(lead.email) === fields.email);
      if (existing) {
        selected = existing;
        blocked = existing.stage === "Closed" || existing.stage === "Do not contact";
        return blocked ? null : current;
      }
      return { ...current, leads: [selected, ...current.leads] };
    });
    if (ok) setEditor({ type: "draft", lead: selected });
    else notify(blocked ? "This lead is closed or marked Do not contact." : "Could not save this contact.", true);
  }

  async function removeLead(id: string) {
    const ok = await commit(current => ({ ...current, leads: current.leads.filter(lead => lead.id !== id) }));
    if (ok) close();
    notify(ok ? "Lead deleted." : "Could not delete the lead.", !ok);
  }

  async function saveDraft(id: string, subject: string, message: string) {
    return commit(current => current.leads.some(lead => lead.id === id && lead.stage !== "Closed" && lead.stage !== "Do not contact")
      ? { ...current, leads: current.leads.map(lead => lead.id === id ? { ...lead, subject, message } : lead) }
      : null);
  }

  async function importLeads(rows: LeadFields[]) {
    const entries = rows.map(lead => ({ ...lead, id: crypto.randomUUID() }));
    let count = 0;
    const ok = await commit(current => {
      const known = new Set(current.leads.map(lead => cleanEmail(lead.email)));
      const fresh = entries.filter(lead => {
        if (known.has(lead.email)) return false;
        known.add(lead.email);
        return true;
      });
      count = fresh.length;
      return { ...current, leads: [...fresh, ...current.leads] };
    });
    notify(ok ? "Imported " + count + (count === 1 ? " lead." : " leads.") : "Could not import leads.", !ok);
    return ok;
  }

  async function saveJob(job: Job) {
    const entry: Application = {
      id: crypto.randomUUID(), stage: "Saved", appliedOn: "", company: job.company.slice(0, 120), role: job.title.slice(0, 120),
      location: job.location.slice(0, 120), url: job.url, notes: "", updatedAt: new Date().toISOString(),
    };
    let existing = false;
    const ok = await commit(current => {
      existing = current.applications.some(app => app.url === entry.url);
      return existing ? current : { ...current, applications: [entry, ...current.applications] };
    });
    notify(ok ? (existing ? "This role is already tracked." : "Role saved to Applications.") : "Could not track this role.", !ok);
  }

  async function signOut() {
    try {
      const result = await authClient.signOut();
      if (result.error) throw new Error("Sign-out failed.");
      window.location.reload();
    } catch { notify("Could not sign out. Try again.", true); }
  }

  function openApplication(application: Application) {
    setEditor({ type: demo ? "example" : "application", application });
  }

  function openAction(action: FollowUp) {
    if (demo) {
      setEditor({ type: "example", action, application: applications.find(app => app.id === action.applicationId) });
    } else {
      setEditor({ type: "follow-up", action });
    }
  }

  const page = {
    overview: { heading: "Job search overview", description: "See open vacancies, your application progress, and upcoming follow-ups." },
    applications: { heading: "Applications", description: "Search your roles and update their application stages." },
    "follow-ups": { heading: "Follow-ups", description: "Review interviews, deadlines, and reminders." },
    jobs: { heading: "Find jobs", description: "Find open roles on selected company career boards and add them to your tracker." },
    collection: { heading: "Vacancy collection", description: "Browse NCR, India, remote, and overseas vacancies. Find hiring contacts and track outreach." },
    leads: { heading: "Outreach contacts", description: "Save recruiters and hiring managers to use in your vacancy campaigns." },
    campaigns: { heading: "Job outreach campaigns", description: "Turn vacancies into personal cold applications and threaded follow-ups." },
    settings: { heading: "Settings", description: "Manage your search preferences and tracker data." },
  }[screen];
  const name = profile.name || account?.name || "";
  const initials = name.trim().split(/\s+/).slice(0, 2).map(word => [...word][0]).join("").toUpperCase();

  return (
    <div className="shell">
      <aside className="sidebar">
        <Brand />
        <nav className="navigation" aria-label="Workspace">
          {screens.map(({ id, label, icon: Icon }) => (
            <a key={id} href={"#" + id} onClick={() => window.scrollTo({ top: 0 })} aria-current={id === screen ? "page" : undefined} className={id === "settings" ? "settings-nav" : undefined}>
              <Icon size={18} strokeWidth={1.9} /><span>{label}</span>
            </a>
          ))}
        </nav>
        <button className="profile" onClick={() => navigate("settings")} aria-label="Search preferences">
          <span className="profile-avatar">{initials || <BriefcaseBusiness size={17} />}</span>
          <span className="profile-copy"><strong>{name || "My workspace"}</strong><small>{profile.targetRole || "Job search"}</small></span>
          <ChevronsUpDown size={14} className="profile-arrow" />
        </button>
      </aside>

      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumbs"><span>Workspace</span><span className="breadcrumb-divider">/</span><strong>{title}</strong></div>
          <div className="topbar-meta">
            {ready && demo && screen !== "overview" && screen !== "jobs" && screen !== "leads" && screen !== "campaigns" && screen !== "collection" && (
              <div className="demo-area">
                <span className="demo-pill"><FlaskConical size={13} /> Example data</span>
                <button className="text-button start-button" onClick={startTracker}>Start fresh <ArrowRight size={14} /></button>
              </div>
            )}
            {cloudEnabled && (account
              ? <button className="text-button" onClick={() => navigate("settings")}>Cloud workspace</button>
              : <button className="button secondary compact-button" onClick={signIn}>Sign in</button>)}
            {today && <span className="topbar-date"><CalendarDays size={15} />{displayDate(today, { weekday: "short", day: "numeric", month: "short" })}</span>}
          </div>
        </header>

        <main className="content" id="main">
          <header className="page-head">
            <div><h1>{page.heading}</h1><p>{page.description}</p></div>
            {ready && screen !== "settings" && screen !== "jobs" && screen !== "campaigns" && screen !== "collection" && (
              <button className="button primary page-action" onClick={screen === "leads" ? addLead : screen === "follow-ups" && !demo && applications.length ? addAction : add}>
                <Plus size={19} strokeWidth={2.1} />
                {screen === "leads" ? "Add lead" : screen === "follow-ups" && !demo && applications.length ? "Add follow-up" : "Add application"}
              </button>
            )}
          </header>

          {today && !account && raw && !saved && <p className="storage-error" role="alert">Your saved workspace couldn’t be read. You can restore a valid backup in Settings.</p>}
          {!ready && !cloud.error && <p className="loading" role="status">Loading workspace…</p>}
          {account && cloud.error && <p className="storage-error" role="alert">Could not sync with Neon. <button className="text-button" onClick={() => window.location.reload()}>Reload workspace</button></p>}
          {screen === "overview" && <VacancyOverview browse={() => navigate("collection")} />}
          {ready && screen === "overview" && <Overview workspace={saved ?? emptyWorkspace()} today={today}
            recent={demo ? [] : recent} pending={demo ? [] : pending}
            openApp={openApplication} openAction={openAction} toggleAction={demo ? undefined : toggleAction}
            add={add} showApplications={() => navigate("applications")} showFollowUps={() => navigate("follow-ups")}
            editGoal={() => setEditor({ type: "goal" })} />}
          {ready && screen === "applications" && <Applications applications={recent} open={openApplication} add={add} />}
          {ready && screen === "follow-ups" && <FollowUps pending={pending} completed={completed} applications={applications}
            today={today} open={openAction} toggle={demo ? undefined : toggleAction} add={addAction} addApplication={add} />}
          {ready && screen === "jobs" && <Jobs applications={applications} realWorkspace={!demo} account={Boolean(account)} signIn={signIn} save={saveJob} prepare={prepareCampaign} />}
          {ready && screen === "collection" && <Collection applications={applications} realWorkspace={!demo} account={Boolean(account)} signIn={signIn} save={saveJob} prepare={prepareCampaign} draft={openHiringDraft} referrals={referrals} refer={openReferral} prepareReferrals={saveReviewedReferrals} />}
          {ready && screen === "leads" && <Leads leads={leads} today={today} add={addLead}
            open={lead => setEditor({ type: "lead", lead })} compose={lead => setEditor({ type: "draft", lead })} importLeads={importLeads}
            refer={lead => openReferral(auditedReferrals.find(target => target.company === lead.company)
              ?? referralTarget(lead.company, "", "", "", "lead:" + lead.id), lead)} />}
          {ready && screen === "campaigns" && <Campaigns account={Boolean(account)} signIn={signIn} seed={campaignSeed} seedEmail={campaignSeedEmail} consumeSeed={() => { setCampaignSeed(null); setCampaignSeedEmail(""); }} contacts={leads} />}
          {ready && screen === "settings" && <Profiles profile={profile} demo={demo} save={saveProfile} exportData={exportData} importData={importData}
            account={account} signOut={signOut} copyLocal={account && local ? () => importWorkspace(local) : undefined} />}
        </main>
      </div>

      {editor?.type === "referral" && <ReferralEditor key={editor.target.id} target={editor.target}
        draft={referrals.find(item => item.id === editor.target.id)} candidate={editor.lead}
        sender={name} close={close} save={saveReferral} />}
      {editor?.type === "example" && <ExampleDetails application={editor.application} action={editor.action} close={close} />}
      {editor?.type === "application" && <ApplicationForm
        key={editor.application?.id ?? "add-application"} application={editor.application} today={today}
        targetRole={profile.targetRole} close={close}
        save={values => saveApplication(values, editor.application?.id)}
        remove={editor.application ? () => deleteApplication(editor.application!.id) : undefined}
        campaign={editor.application ? () => prepareCampaign(editor.application!) : undefined}
        referral={editor.application ? () => {
          const app = editor.application!;
          openReferral(referralTarget(app.company, app.role, app.url, app.location, "application:" + app.id));
        } : undefined}
        schedule={editor.application ? () => setEditor({ type: "follow-up", applicationId: editor.application!.id }) : undefined} />}
      {editor?.type === "follow-up" && <FollowUpForm
        key={editor.action?.id ?? "add-follow-up"} action={editor.action} applicationId={editor.applicationId}
        applications={recent} today={today} close={close}
        save={values => saveAction(values, editor.action?.id)}
        remove={editor.action ? () => deleteAction(editor.action!.id) : undefined} />}
      {editor?.type === "account" && <AccountDialog close={close} />}
      {editor?.type === "lead" && <LeadEditor key={editor.lead?.id ?? "new-lead"} lead={editor.lead} today={today}
        close={close} save={fields => saveLead(fields, editor.lead?.id)}
        remove={editor.lead ? () => removeLead(editor.lead!.id) : undefined} />}
      {editor?.type === "draft" && <OutreachDraft lead={editor.lead} profile={{ ...profile, name }} close={close}
        save={(subject, message) => saveDraft(editor.lead.id, subject, message)} />}
      {editor?.type === "goal" && (
        <Modal title="Weekly application goal" description={demo ? "Saving a goal starts your own tracker with an empty application list." : "The goal resets each Monday."} close={close}>
          <form onSubmit={async event => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            if (await saveProfile({ weeklyGoal: Number(fields.get("goal")) })) close();
          }}>
            <div className="form-body"><label>Applications per week<input name="goal" autoFocus type="number" required min={1} max={100} defaultValue={profile.weeklyGoal} /></label></div>
            <footer className="modal-footer">
              <div className="modal-buttons">
                <button type="button" className="button secondary" onClick={close}>Cancel</button>
                <button type="submit" className="button primary">Save goal</button>
              </div>
            </footer>
          </form>
        </Modal>
      )}

      <div className="notice-region" aria-live="polite" aria-atomic="true">
        {notice && <div className={"notice" + (notice.error ? " error-notice" : "")}>{!notice.error && <Check size={16} />}{notice.text}</div>}
      </div>
    </div>
  );
}
