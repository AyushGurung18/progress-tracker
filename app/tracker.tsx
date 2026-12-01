"use client";

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { ChangeEvent, FormEvent } from "react";
import {
  ArrowRight, BriefcaseBusiness, CalendarDays, Check, ChevronsUpDown, Download, FlaskConical,
  LayoutGrid, Plus, Search, Settings, Upload,
} from "lucide-react";
import {
  dateKey, displayDate, emptyWorkspace, parseWorkspace, sampleWorkspace, stages, storageEvent, storageKey,
} from "../lib/tracker";
import type { Application, FollowUp, Profile, Workspace } from "../lib/tracker";
import { ApplicationForm, ExampleDetails, FollowUpForm, Modal } from "./forms";
import type { SaveApplication, SaveFollowUp } from "./forms";
import { ActionRow, ApplicationTable, EmptyState, Overview } from "./overview";

const screens = [
  { id: "overview", label: "Overview", icon: LayoutGrid },
  { id: "applications", label: "Applications", icon: BriefcaseBusiness },
  { id: "follow-ups", label: "Follow-ups", icon: CalendarDays },
  { id: "settings", label: "Settings", icon: Settings },
] as const;

type Screen = typeof screens[number]["id"];
type Editor =
  | { type: "application"; application?: Application }
  | { type: "follow-up"; action?: FollowUp; applicationId?: string }
  | { type: "example"; application?: Application; action?: FollowUp }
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

function Profiles({ profile, demo, save, exportData, importData }: {
  profile: Profile;
  demo: boolean;
  save: (profile: Profile) => void;
  exportData: () => void;
  importData: (file: File) => Promise<void>;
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
        <header className="section-head"><div><h2>Backups</h2><p>Applications and follow-ups are stored in this browser. Download a backup to keep a copy or move to another device.</p></div></header>
        <div className="backup-buttons">
          <button className="button secondary" disabled={demo} onClick={exportData}><Download size={17} /> Download backup</button>
          <button className="button secondary" onClick={() => fileInput.current?.click()}><Upload size={17} /> Import backup</button>
          <input ref={fileInput} type="file" accept=".json,application/json" hidden onChange={handleImport} />
          <p>Import adds missing entries and keeps your current records.</p>
        </div>
      </section>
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

export default function Tracker() {
  const today = useSyncExternalStore(subscribeDay, dateKey, () => "");
  const raw = useSyncExternalStore(subscribeWorkspace, readWorkspace, () => "");
  const screen = useSyncExternalStore(subscribeScreen, readScreen, () => "overview" as Screen);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saved = useMemo(() => parseWorkspace(raw), [raw]);
  const example = useMemo(() => today ? sampleWorkspace(today) : emptyWorkspace(), [today]);
  const workspace = saved ?? (raw ? emptyWorkspace() : example);
  const demo = !saved && !raw;
  const { profile, applications, followUps } = workspace;
  const recent = [...applications].sort((left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt));
  const ordered = [...followUps].sort((left, right) => (left.date + left.time).localeCompare(right.date + right.time));
  const pending = ordered.filter(action => !action.completed);
  const completed = ordered.filter(action => action.completed).reverse();
  const title = screens.find(item => item.id === screen)?.label ?? "Overview";
  const close = () => setEditor(null);
  const add = () => setEditor({ type: "application" });
  const addAction = () => setEditor({ type: "follow-up" });

  function notify(text: string, error = false) {
    setNotice({ text, error });
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), error ? 8500 : 3800);
  }

  function navigate(next: Screen) {
    window.location.hash = next;
    window.scrollTo({ top: 0 });
  }

  function commit(update: (current: Workspace) => Workspace | null, repair = false) {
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

  function startTracker() {
    const ok = commit(current => current);
    notify(ok ? "Your tracker is ready." : "Browser storage is unavailable.", !ok);
  }

  function saveApplication(values: SaveApplication, id?: string) {
    const app = { ...values, id: id ?? crypto.randomUUID(), updatedAt: new Date().toISOString() };
    const ok = commit(current => {
      if (id && !current.applications.some(entry => entry.id === id)) return null;
      return {
        ...current,
        applications: id ? current.applications.map(entry => entry.id === id ? app : entry) : [app, ...current.applications],
      };
    });
    if (ok) notify(id ? "Application updated." : "Application added.");
    return ok;
  }

  function deleteApplication(id: string) {
    const ok = commit(current => ({
      ...current,
      applications: current.applications.filter(app => app.id !== id),
      followUps: current.followUps.filter(action => action.applicationId !== id),
    }));
    if (ok) close();
    notify(ok ? "Application deleted." : "Couldn’t delete the application.", !ok);
  }

  function saveAction(values: SaveFollowUp, id?: string) {
    const ok = commit(current => {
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

  function deleteAction(id: string) {
    const ok = commit(current => ({ ...current, followUps: current.followUps.filter(action => action.id !== id) }));
    if (ok) close();
    notify(ok ? "Follow-up deleted." : "Couldn’t delete the follow-up.", !ok);
  }

  function toggleAction(action: FollowUp) {
    const ok = commit(current => current.followUps.some(entry => entry.id === action.id) ? {
      ...current,
      followUps: current.followUps.map(entry => entry.id === action.id ? { ...entry, completed: !action.completed } : entry),
    } : null);
    notify(ok ? (action.completed ? "Follow-up reopened." : "Follow-up completed.") : "Couldn’t update the follow-up.", !ok);
  }

  function saveProfile(values: Partial<Profile>) {
    const ok = commit(current => ({ ...current, profile: { ...current.profile, ...values } }));
    notify(ok ? "Settings saved." : "Couldn’t save settings.", !ok);
    return ok;
  }

  function exportData() {
    const latest = parseWorkspace(readWorkspace());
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
        notify("This backup is too large for browser storage.", true);
        return;
      }
      const incoming = parseWorkspace(await file.text());
      if (!incoming) {
        notify("Choose a valid Shortlist JSON backup.", true);
        return;
      }
      const wasEmpty = !parseWorkspace(readWorkspace());
      const count = { applications: 0, followUps: 0 };
      const ok = commit(current => {
        const knownApps = new Set(current.applications.map(app => app.id));
        const knownActions = new Set(current.followUps.map(action => action.id));
        const newApps = incoming.applications.filter(app => !knownApps.has(app.id));
        const newActions = incoming.followUps.filter(action => !knownActions.has(action.id));
        count.applications = newApps.length;
        count.followUps = newActions.length;
        return {
          ...current,
          profile: wasEmpty ? incoming.profile : current.profile,
          applications: [...current.applications, ...newApps],
          followUps: [...current.followUps, ...newActions],
        };
      }, true);
      notify(ok ? `Imported ${count.applications} ${count.applications === 1 ? "application" : "applications"} and ${count.followUps} ${count.followUps === 1 ? "follow-up" : "follow-ups"}.` : "Couldn’t save the imported backup.", !ok);
    } catch {
      notify("Couldn’t read that backup file.", true);
    }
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
    overview: { heading: "Job search overview", description: "See where your applications stand and what’s due next." },
    applications: { heading: "Applications", description: "Search your roles and update their application stages." },
    "follow-ups": { heading: "Follow-ups", description: "Review interviews, deadlines, and reminders." },
    settings: { heading: "Settings", description: "Manage your search preferences and tracker data." },
  }[screen];
  const initials = profile.name.trim().split(/\s+/).slice(0, 2).map(word => [...word][0]).join("").toUpperCase();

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
          <span className="profile-copy"><strong>{profile.name || "My workspace"}</strong><small>{profile.targetRole || "Job search"}</small></span>
          <ChevronsUpDown size={14} className="profile-arrow" />
        </button>
      </aside>

      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumbs"><span>Workspace</span><span className="breadcrumb-divider">/</span><strong>{title}</strong></div>
          <div className="topbar-meta">
            {today && demo && (
              <div className="demo-area">
                <span className="demo-pill"><FlaskConical size={13} /> Example data</span>
                <button className="text-button start-button" onClick={startTracker}>Start fresh <ArrowRight size={14} /></button>
              </div>
            )}
            {today && <span className="topbar-date"><CalendarDays size={15} />{displayDate(today, { weekday: "short", day: "numeric", month: "short" })}</span>}
          </div>
        </header>

        <main className="content" id="main">
          <header className="page-head">
            <div><h1>{page.heading}</h1><p>{page.description}</p></div>
            {today && screen !== "settings" && (
              <button className="button primary page-action" onClick={screen === "follow-ups" && !demo && applications.length ? addAction : add}>
                <Plus size={19} strokeWidth={2.1} />
                {screen === "follow-ups" && !demo && applications.length ? "Add follow-up" : "Add application"}
              </button>
            )}
          </header>

          {today && raw && !saved && <p className="storage-error" role="alert">Your saved workspace couldn’t be read. You can restore a valid backup in Settings.</p>}
          {!today && <p className="loading" role="status">Loading workspace…</p>}
          {today && screen === "overview" && <Overview workspace={workspace} today={today} recent={recent} pending={pending}
            openApp={openApplication} openAction={openAction} toggleAction={demo ? undefined : toggleAction}
            add={add} showApplications={() => navigate("applications")} showFollowUps={() => navigate("follow-ups")}
            editGoal={() => setEditor({ type: "goal" })} />}
          {today && screen === "applications" && <Applications applications={recent} open={openApplication} add={add} />}
          {today && screen === "follow-ups" && <FollowUps pending={pending} completed={completed} applications={applications}
            today={today} open={openAction} toggle={demo ? undefined : toggleAction} add={addAction} addApplication={add} />}
          {today && screen === "settings" && <Profiles profile={profile} demo={demo} save={saveProfile} exportData={exportData} importData={importData} />}
        </main>
      </div>

      {editor?.type === "example" && <ExampleDetails application={editor.application} action={editor.action} close={close} />}
      {editor?.type === "application" && <ApplicationForm
        key={editor.application?.id ?? "add-application"} application={editor.application} today={today}
        targetRole={profile.targetRole} close={close}
        save={values => saveApplication(values, editor.application?.id)}
        remove={editor.application ? () => deleteApplication(editor.application!.id) : undefined}
        schedule={editor.application ? () => setEditor({ type: "follow-up", applicationId: editor.application!.id }) : undefined} />}
      {editor?.type === "follow-up" && <FollowUpForm
        key={editor.action?.id ?? "add-follow-up"} action={editor.action} applicationId={editor.applicationId}
        applications={recent} today={today} close={close}
        save={values => saveAction(values, editor.action?.id)}
        remove={editor.action ? () => deleteAction(editor.action!.id) : undefined} />}
      {editor?.type === "goal" && (
        <Modal title="Weekly application goal" description={demo ? "Saving a goal starts your own tracker with an empty application list." : "The goal resets each Monday."} close={close}>
          <form onSubmit={event => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            if (saveProfile({ weeklyGoal: Number(fields.get("goal")) })) close();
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
