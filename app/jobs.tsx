"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUpRight, Bell, Bookmark, Check, RefreshCw } from "lucide-react";
import { defaultJobFilters, parseJobFilters, refreshMs } from "../lib/job-search";
import type { Feed, Job, JobFilters } from "../lib/job-search";
import type { Application } from "../lib/tracker";
import { dateKey, displayDate } from "../lib/tracker";
import { EmptyState } from "./overview";

const filtersKey = "shortlist.job-filters.v1";
const deviceKey = "shortlist.job-alert-device.v1";
const openTabKey = "shortlist.open-tab-alerts.v1";
const listSize = 18;
type AlertStatus = { configured: boolean; signedIn: boolean; enabled: boolean; checkedAt?: string; lastAlertAt?: string; filters?: JobFilters };

function readFilters(): JobFilters {
  try {
    return parseJobFilters(JSON.parse(window.localStorage.getItem(filtersKey) ?? "null")) ?? defaultJobFilters;
  } catch { return defaultJobFilters; }
}

function device(create = false) {
  const existing = window.localStorage.getItem(deviceKey);
  if (!existing && create) {
    const next = crypto.randomUUID();
    window.localStorage.setItem(deviceKey, next);
    return next;
  }
  return existing ?? "";
}

function clockStamp(value: string) {
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(value));
}

async function showOpenTabAlert(title: string, body: string) {
  await navigator.serviceWorker.register("/shortlist-worker.js");
  const worker = await navigator.serviceWorker.ready;
  await worker.showNotification(title, { body, tag: "shortlist-job-alert", icon: "/icon.png" });
}

async function alertRequest(action: string, body: object = {}) {
  const response = await fetch("/api/job-alerts", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-shortlist-device": device(true) },
    body: JSON.stringify({ action, ...body }),
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || "Could not update alerts.");
  return payload;
}

export function Jobs({ applications, account, signIn, save, prepare }: {
  applications: Application[];
  account: boolean;
  signIn: () => void;
  save: (job: Job) => Promise<void>;
  prepare: (app: Application) => void;
}) {
  const [filters, setFilters] = useState(readFilters);
  const [feed, setFeed] = useState<Feed | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [limit, setLimit] = useState(listSize);
  const [saving, setSaving] = useState("");
  const [onlineMessage, setOnlineMessage] = useState("");
  const [status, setStatus] = useState<AlertStatus | null>(null);
  const [alertText, setAlertText] = useState("");
  const [alertBusy, setAlertBusy] = useState(false);
  const [openTabAlerts, setOpenTabAlerts] = useState(() => {
    try { return window.localStorage.getItem(openTabKey) === "on"; }
    catch { return false; }
  });

  function saveOpenTabAlerts(enabled: boolean) {
    setOpenTabAlerts(enabled);
    try {
      if (enabled) window.localStorage.setItem(openTabKey, "on");
      else window.localStorage.removeItem(openTabKey);
    } catch { /* This visit can still receive alerts. */ }
  }
  const pending = useRef<AbortController | null>(null);
  const baseline = useRef<{ filters: JobFilters; seen: Set<string>; boards: Set<string> } | null>(null);
  const [newJobs, setNewJobs] = useState<Set<string>>(new Set());

  const refresh = useCallback(async () => {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/jobs?" + new URLSearchParams(filters), { signal: controller.signal, cache: "no-store" });
      if (!response.ok) throw new Error("Feed unavailable");
      const incoming = await response.json() as Feed;
      if (controller.signal.aborted) return;
      setFeed(incoming);
      if (!incoming.boards.some(board => board.available)) {
        setError("The career boards are unavailable right now. Try again shortly.");
        return;
      }

      const snapshot = baseline.current;
      if (snapshot?.filters === filters) {
        const fresh = incoming.jobs.filter(job => snapshot.boards.has(job.board) && !snapshot.seen.has(job.id));
        if (fresh.length) {
          setNewJobs(current => new Set([...current, ...fresh.map(job => job.id)]));
          setOnlineMessage(fresh.length === 1 ? "1 new match found." : fresh.length + " new matches found.");
          if (openTabAlerts && Notification.permission === "granted") {
            void showOpenTabAlert(fresh.length === 1 ? "New job match" : fresh.length + " new job matches",
              fresh.slice(0, 2).map(job => job.title + " · " + job.company).join("\n")).catch(() => {});
          }
        }
      }

      baseline.current = {
        filters,
        seen: new Set([...(snapshot?.filters === filters ? snapshot.seen : []), ...incoming.jobs.map(job => job.id)]),
        boards: new Set([...(snapshot?.filters === filters ? snapshot.boards : []), ...incoming.boards.filter(board => board.available).map(board => board.id)]),
      };
    } catch {
      if (!controller.signal.aborted) setError("Could not check listings. Try again shortly.");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [filters, openTabAlerts]);

  const loadAlertStatus = useCallback(async () => {
    try {
      const response = await fetch("/api/job-alerts", { cache: "no-store", headers: { "x-shortlist-device": device() } });
      if (!response.ok) throw new Error("Status unavailable");
      setStatus(await response.json());
    } catch {
      setAlertText("Could not check the browser alert status.");
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(refresh, refreshMs);
    return () => {
      window.clearInterval(timer);
      pending.current?.abort();
    };
  }, [refresh]);

  useEffect(() => {
    void loadAlertStatus();
    const timer = window.setInterval(loadAlertStatus, refreshMs);
    return () => window.clearInterval(timer);
  }, [loadAlertStatus]);

  async function enableAlerts() {
    setAlertBusy(true);
    setAlertText("");
    try {
      if (!("serviceWorker" in navigator) || !("Notification" in window)) {
        throw new Error("Use a browser that supports notifications to enable alerts.");
      }
      if (await Notification.requestPermission() !== "granted") throw new Error("Allow notifications in your browser settings.");
      await navigator.serviceWorker.register("/shortlist-worker.js");
      if (!status?.configured || !("PushManager" in window)) {
        saveOpenTabAlerts(true);
        setAlertText("Alerts are on while Find jobs is open.");
        return;
      }
      const { publicKey } = await alertRequest("key");
      const registration = await navigator.serviceWorker.ready;
      const current = await registration.pushManager.getSubscription();
      const subscription = current ?? await registration.pushManager.subscribe({
        userVisibleOnly: true, applicationServerKey: publicKey,
      }).catch(() => null);
      if (!subscription) {
        saveOpenTabAlerts(true);
        setAlertText("This browser could not enroll in background push. Alerts are on while Find jobs is open.");
        return;
      }
      await alertRequest("enable", { subscription: subscription.toJSON(), filters });
      saveOpenTabAlerts(false);
      setAlertText("Browser alerts are enabled for new matches.");
    } catch (error) {
      setAlertText(error instanceof Error ? error.message : "Could not enable browser alerts.");
    } finally {
      await loadAlertStatus();
      setAlertBusy(false);
    }
  }

  async function manageAlert(action: "test" | "disable") {
    setAlertBusy(true);
    setAlertText("");
    try {
      if (action === "test" && openTabAlerts && !status?.enabled) {
        await showOpenTabAlert("Shortlist test alert", "New matches will alert you while Find jobs is open.");
        setAlertText("Test notification shown.");
        return;
      }
      if (status?.enabled) await alertRequest(action);
      if (action === "disable") {
        saveOpenTabAlerts(false);
        const registration = await navigator.serviceWorker.getRegistration();
        try { await (await registration?.pushManager?.getSubscription())?.unsubscribe(); } catch { /* The server has already removed this watch. */ }
      }
      setAlertText(action === "test" ? "Test alert accepted by the browser push service." : "Browser alerts are off.");
    } catch (error) {
      setAlertText(error instanceof Error ? error.message : "Could not update browser alerts.");
    } finally {
      await loadAlertStatus();
      setAlertBusy(false);
    }
  }

  const savedUrls = new Map(applications.map(app => [app.url, app]));
  const jobs = feed?.jobs ?? [];
  const onlineCount = feed?.boards.filter(board => board.available).length ?? 0;
  const alertsNeedUpdate = status?.enabled && status.filters &&
    (status.filters.roles !== filters.roles || status.filters.locations !== filters.locations);

  return (
    <>
      <div className="job-controls">
        <section className="panel">
          <header className="section-head"><h2>Search filters</h2></header>
          <form key={JSON.stringify(filters)} onSubmit={event => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const next = parseJobFilters({ roles: form.get("roles"), locations: form.get("locations") });
            if (!next) return;
            try { window.localStorage.setItem(filtersKey, JSON.stringify(next)); }
            catch { setOnlineMessage("Search settings are available for this visit."); }
            setLimit(listSize);
            setNewJobs(new Set());
            setFeed(null);
            setFilters(next);
          }}>
            <div className="form-body job-filter-body">
              <label>Job titles and keywords<textarea name="roles" rows={2} maxLength={400} defaultValue={filters.roles} /></label>
              <label>Locations<textarea name="locations" rows={2} maxLength={400} defaultValue={filters.locations} /></label>
              <p className="form-detail">Separate alternatives with commas. Clear a field to search all titles or locations.</p>
            </div>
            <div className="settings-footer"><button className="button secondary" type="submit">Apply filters</button></div>
          </form>
        </section>

        <section className="panel">
          <header className="section-head"><h2>Browser alerts</h2><Bell size={17} /></header>
          <div className="alert-content">
            <p className="form-detail">
              {status?.enabled
                ? "On for this browser. Alerts are sent after a scheduled check finds a new match."
                : openTabAlerts ? "On while Find jobs is open in this browser." : status?.configured
                  ? "Get notified when a scheduled check finds a new role matching your filters."
                  : "Get notified when Find jobs finds a new role matching your filters while this page is open."}
            </p>
            {status?.checkedAt && <p className="form-detail">Last alert check {clockStamp(status.checkedAt)}</p>}
            {alertsNeedUpdate && <p className="form-detail">Your search filters changed. Update alerts to use the new filters.</p>}
            <div className="section-tools">
              {account && status?.configured && (!status.enabled || alertsNeedUpdate) && <button className="button secondary" disabled={alertBusy} onClick={enableAlerts}>{status.enabled ? "Update alert filters" : "Enable alerts"}</button>}
              {!account && status?.configured && <button className="button secondary" onClick={signIn}>Sign in to enable</button>}
              {status && !status.configured && !openTabAlerts && <button className="button secondary" disabled={alertBusy} onClick={enableAlerts}>Enable tab alerts</button>}
              {(status?.enabled || openTabAlerts) && <>
                <button className="button secondary" disabled={alertBusy} onClick={() => manageAlert("test")}>Send test alert</button>
                <button className="text-button" disabled={alertBusy} onClick={() => manageAlert("disable")}>Turn off</button>
              </>}
            </div>
            {status && !status.configured && <p className="form-detail">Background alerts are unavailable on this installation.</p>}
            {alertText && <p className="form-detail" role="status">{alertText}</p>}
          </div>
        </section>
      </div>

      <section className="panel job-feed" aria-label="Live job openings">
        <header className="section-head">
          <div>
            <h2>Open roles {feed && onlineCount > 0 ? <span className="count-pill">{jobs.length}</span> : null}</h2>
            <p>{feed ? "Checked " + clockStamp(feed.checkedAt) : "Live company career boards"} · Refreshes every 5 minutes while open</p>
          </div>
          <div className="campaign-actions">
            <a href="#collection" className="button secondary compact-button">Browse full catalog</a>
            <button className="button secondary compact-button" disabled={loading} onClick={() => { setOnlineMessage(""); void refresh(); }}><RefreshCw size={15} /> {loading ? "Checking…" : "Refresh"}</button>
          </div>
        </header>
        <div className="job-feed-notes">
          {feed && (
            <details className="board-list">
              <summary>{onlineCount} of {feed.boards.length} career boards available</summary>
              <ul>{feed.boards.map(board => <li key={board.id}>{board.company} <span>{board.available ? "Available" : "Unavailable"}</span></li>)}</ul>
            </details>
          )}
          {onlineMessage && <p className="form-detail" role="status">{onlineMessage}</p>}
          {error && <p className="inline-error" role="alert">{error}</p>}
        </div>
        {jobs.length ? (
          <>
            <div className="job-list">
              {jobs.slice(0, limit).map(job => {
                const saved = savedUrls.get(job.url);
                const tracked = Boolean(saved);
                return (
                  <article className="job-row" key={job.id}>
                    <div>
                      <h3><a href={job.url} target="_blank" rel="noopener noreferrer">{job.title} <ArrowUpRight size={14} /></a>{newJobs.has(job.id) && <span className="count-pill">New</span>}</h3>
                      <p>{[job.company, job.location].filter(Boolean).join(" · ")}</p>
                    </div>
                    <div className="job-date">{job.date && <time dateTime={job.date}>{job.dateLabel} {displayDate(dateKey(new Date(job.date)))}</time>}</div>
                    <div className="campaign-actions">
                    <button
                      className="button secondary compact-button"
                      disabled={tracked || saving === job.id}
                      onClick={async () => {
                        setSaving(job.id);
                        try { await save(job); } finally { setSaving(""); }
                      }}
                    >{tracked ? <Check size={15} /> : <Bookmark size={15} />}{tracked ? "Tracked" : "Track role"}</button>
                    {saved && <button className="text-button" onClick={() => prepare(saved)}>Prepare outreach</button>}
                    </div>
                  </article>
                );
              })}
            </div>
            {jobs.length > limit && <div className="section-footer"><button className="button secondary" onClick={() => setLimit(limit + listSize)}>Show more roles</button></div>}
          </>
        ) : !loading && !error ? <EmptyState heading="No open roles match" detail="Try broader keywords or clear the location filter." /> : null}
      </section>
    </>
  );
}
