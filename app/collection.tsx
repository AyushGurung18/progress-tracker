"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUpRight, Bookmark, Check, RefreshCw } from "lucide-react";
import type { Job } from "../lib/job-search";
import type { Application } from "../lib/tracker";
import { EmptyState } from "./overview";
import { Modal } from "./forms";
import { HiringContacts } from "./hiring-contacts";
import type { LeadFields } from "../lib/outreach";
import { Referrals } from "./referrals";
import { referralTarget } from "../lib/referrals";
import type { Referral, ReferralTarget } from "../lib/referrals";

type Totals = { vacancies: number; published_30: number; matches: number; with_email: number; matches_with_email: number; inboxes: number; ncr_open: number; ncr_published_30: number; ncr_software_published_30: number; india_open: number; remote_india_open: number; sponsored_open: number };
type Run = { id: string; created_at: string; finished_at: string | null; last_progress_at: string; total: number; queued: number; fetching: number; saving: number; done: number; failed: number };
type Task = { board_id: string; company: string; provider: string; stage: "queued" | "fetching" | "saving" | "done" | "failed"; listed: number; matched: number; with_email: number; detail: string };
type Status = { totals: Totals; runs: Run[]; sources: Task[] };
type CatalogJob = { id: string; title: string; company: string; location: string; url: string; source_date: string | null; date_label: "Published" | "Updated" | "Seen"; board: string; matched: boolean; email: string; remote_status: "" | "india" | "restricted" | "unknown"; visa_sponsorship: boolean; provider: string };
type ProgressRow = { id: string; company: string; role: string; email: string; state: string; sent_count: number; next_at: string | null; detail: string };
type Progress = { groups: { state: string; sent_count: number; total: number }[]; rows: ProgressRow[]; more: boolean };
type Scope = "matches" | "email" | "all";
type Region = "ncr" | "india" | "remote-india" | "remote-all" | "abroad" | "all";
type ScanScope = "ncr" | "expanded" | "all";

const taskStages = { queued: "Queued", fetching: "Fetching", saving: "Saving", done: "Done", failed: "Failed" };
const stages = Object.entries(taskStages) as [Task["stage"], string][];
const count = new Intl.NumberFormat("en-IN");
const jobDate = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
function stamp(date: string) {
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(date));
}
function stageOf(state: string, sent: number) {
  if (state === "active") return ["Scheduled", "Emailed", "Follow-up sent"][sent] ?? "Active";
  return ({ draft: "Draft", done: "Sequence complete", stopped: "Stopped", replied: "Replied", interview: "Interview", review: "Needs review" })[state] ?? state;
}
function isDone(state: string) { return ["done","stopped","replied","interview"].includes(state); }
async function read<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: "no-store", ...init });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? "Could not load this view.");
  return data;
}
function message(error: unknown) { return error instanceof Error ? error.message : "Could not complete the request."; }

function RunPanel({ status, runId, selectRun, start, busy }: {
  status: Status; runId: string; selectRun: (id: string) => void; start: (region: ScanScope) => void; busy: boolean;
}) {
  const active = status.runs.find(run => !run.finished_at);
  const canResume = active && Date.now() - Date.parse(active.last_progress_at) >= 300_000;
  const run = status.runs.find(run => run.id === runId) ?? status.runs[0];
  const [filter, setFilter] = useState<Task["stage"] | "all">("all");
  const [expanded, setExpanded] = useState(false);
  const [scanRegion, setScanRegion] = useState<ScanScope>("ncr");
  const sources = status.sources.filter(source => filter === "all" || source.stage === filter);
  const settled = run ? run.done + run.failed : 0;
  const bulk = status.sources.find(source => source.provider === "openapply" || source.provider === "stapply");
  return (
    <section className="panel collection-run">
      <header className="section-head">
        <div><h2>Collection runs</h2>{run && <p>{run.finished_at ? "Finished " + stamp(run.finished_at) : "Started " + stamp(run.created_at)}</p>}</div>
        <div className="campaign-actions">
          <select className="stage-filter" aria-label="Scan sources" value={scanRegion} disabled={busy || Boolean(active)}
            onChange={event => setScanRegion(event.target.value as ScanScope)}>
            <option value="ncr">NCR-focused boards</option><option value="expanded">Remote, sponsorship and hiring inboxes</option><option value="all">All boards</option>
          </select>
          <button className="button secondary compact-button" disabled={busy || Boolean(active && !canResume)} onClick={() => start(scanRegion)}>
            <RefreshCw size={15} />{busy ? "Queuing…" : canResume ? "Resume scan" : active ? "Scan running" : "Run scan"}
          </button>
        </div>
      </header>
      {run ? (
        <div className="collection-run-body">
          <div className="collection-run-controls">
            <span className={"stage-badge " + (run.finished_at ? run.failed ? "screening" : "offer" : "applied")}>
              {run.finished_at ? run.failed ? "Finished with errors" : "Complete" : "Ongoing"}
            </span>
            <label className="sr-only" htmlFor="collection-run-picker">Collection run</label>
            <select id="collection-run-picker" className="stage-filter" value={run.id} onChange={event => selectRun(event.target.value)}>
              {status.runs.map(item => <option key={item.id} value={item.id}>{stamp(item.created_at)} · {item.total} sources</option>)}
            </select>
          </div>
          <progress className="goal-progress" aria-label="Completed or failed sources" max={run.total || 1} value={settled} />
          <p className="form-detail">{settled} of {run.total} sources processed{bulk && " · " + bulk.detail + " · " + count.format(bulk.listed) + " listings " + (run.finished_at ? "imported" : "processed")}</p>
          <div className="collection-stages">
            {stages.map(([value, label]) => <button key={value} className="button secondary compact-button" aria-pressed={filter === value} onClick={() => {
              setFilter(filter === value ? "all" : value);
              setExpanded(true);
            }}>{label} <strong>{run[value]}</strong></button>)}
          </div>
          <details open={expanded} onToggle={event => setExpanded(event.currentTarget.open)}>
            <summary>{filter === "all" ? "Source details" : taskStages[filter] + " sources"} ({sources.length})</summary>
            <div className="source-status-table">
              <table>
                <thead><tr><th>Employer / board</th><th>Stage</th><th>Vacancies</th><th>Matches</th><th>Emails</th></tr></thead>
                <tbody>{sources.map(source => <tr key={source.board_id}>
                  <td><strong>{source.company}</strong> <small>{source.provider}</small>{source.detail && <small className="source-detail">{source.detail}</small>}</td>
                  <td>{taskStages[source.stage]}</td><td>{source.listed}</td><td>{source.matched}</td><td>{source.with_email}</td>
                </tr>)}</tbody>
              </table>
            </div>
          </details>
        </div>
      ) : <EmptyState heading="No collection run yet" detail="Run a scan to populate the vacancy catalog." />}
    </section>
  );
}

function Catalog({ applications, revision, save, prepare, refer }: {
  applications: Application[]; revision?: string; save: (job: Job) => Promise<unknown>;
  prepare: (app: Application, email?: string) => void;
  refer: (target: ReferralTarget) => void;
}) {
  const [scope, setScope] = useState<Scope>("matches");
  const [region, setRegion] = useState<Region>("ncr");
  const [days, setDays] = useState("30");
  const [dateType, setDateType] = useState("published");
  const [juniorMid, setJuniorMid] = useState(false);
  const [sponsored, setSponsored] = useState(true);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [result, setResult] = useState<{ rows: CatalogJob[]; cursor: string | null }>({ rows: [], cursor: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState("");
  const request = useRef<AbortController | null>(null);
  const searchParams = useCallback((cursor = "") => new URLSearchParams({
    q: search, scope: scope === "matches" ? "matches" : "all", email: scope === "email" ? "1" : "",
    region, days, published: dateType === "published" ? "1" : "", juniorMid: scope === "matches" && juniorMid ? "1" : "",
    sponsored: region === "abroad" && sponsored ? "1" : "", cursor,
  }), [search, scope, region, days, dateType, juniorMid, sponsored]);

  useEffect(() => {
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError("");
    read<{ rows: CatalogJob[]; cursor: string | null }>("/api/collection/catalog?" + searchParams(), { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setResult(data); })
      .catch(err => { if (!controller.signal.aborted) setError(message(err)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [searchParams, revision]);

  const saved = new Map(applications.map(app => [app.url, app]));
  return (
    <section className="panel">
      <header className="section-head"><div><h2>Vacancy catalog</h2><p>Filter vacancies by location, role, and source date.</p></div></header>
      <form className="table-toolbar" onSubmit={event => { event.preventDefault(); setSearch(query); }}>
        <select className="stage-filter" aria-label="Vacancy region" disabled={loading} value={region} onChange={event => {
          const next = event.target.value as Region;
          setRegion(next);
          setDateType(next === "ncr" ? "published" : "any");
        }}>
          <option value="ncr">Delhi NCR</option>
          <option value="india">All India</option>
          <option value="remote-india">Remote · India eligible</option>
          <option value="abroad">Overseas</option>
          <option value="remote-all">All remote roles</option>
          <option value="all">All locations</option>
        </select>
        <select className="stage-filter" aria-label="Vacancy age" disabled={loading} value={days} onChange={event => setDays(event.target.value)}>
          <option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="0">Any date</option>
        </select>
        <select className="stage-filter" aria-label="Vacancy date type" disabled={loading} value={dateType} onChange={event => setDateType(event.target.value)}>
          <option value="published">Published date only</option><option value="any">Published or updated date</option>
        </select>
        <select className="stage-filter" aria-label="Vacancy scope" disabled={loading} value={scope} onChange={event => setScope(event.target.value as Scope)}>
          <option value="matches">{region === "all" ? "Target matches" : "Software and related roles"}</option>
          <option value="email">With application email</option>
          <option value="all">All open vacancies</option>
        </select>
        {scope === "matches" && <label className="collection-seniority"><input type="checkbox" disabled={loading} checked={juniorMid}
          onChange={event => setJuniorMid(event.target.checked)} /> Hide senior and lead titles</label>}
        {region === "abroad" && <label className="collection-seniority"><input type="checkbox" disabled={loading} checked={sponsored}
          onChange={event => setSponsored(event.target.checked)} /> Source flags visa sponsorship</label>}
        <label className="search-field"><span className="sr-only">Search vacancies</span><input type="search" maxLength={120} placeholder="Company, title, or location" value={query} onChange={event => setQuery(event.target.value)} /></label>
        <button className="button secondary compact-button" disabled={loading}>Search</button>
      </form>
      {error && <p role="alert" className="campaign-feedback">{error}</p>}
      {!result.rows.length && <EmptyState heading={loading ? "Loading vacancies…" : "No vacancies in this filter"} />}
      {result.rows.map(job => {
        const application = saved.get(job.url);
        return <article className="catalog-row" key={job.id}>
          <div>
            <h3><a href={job.url} target="_blank" rel="noopener noreferrer">{job.title} <ArrowUpRight size={14} /></a></h3>
            <p>{job.company}{job.location ? " · " + job.location : ""}</p>
            <p>{job.source_date ? job.date_label + " " + jobDate.format(new Date(job.source_date)) : "Publication date unavailable"}</p>
            {job.visa_sponsorship && <p><span className="stage-badge offer">Source flags visa sponsorship</span></p>}
            {region === "abroad" && !job.visa_sponsorship && <p>Check visa and work authorization on the posting</p>}
            {job.remote_status && <p><span className={"stage-badge " + (job.remote_status === "india" ? "offer" : "saved")}>{
              job.remote_status === "india" ? "Remote from India" : job.remote_status === "restricted" ? "Location restricted" : "Check remote eligibility"
            }</span></p>}
            {job.provider === "openapply" && <p>Source <a href="https://huggingface.co/datasets/edwarddgao/open-apply-jobs" target="_blank" rel="noreferrer">Open-Apply Jobs snapshot</a></p>}
            {job.provider === "stapply" && <p>Source <a href="https://data.stapply.ai/" target="_blank" rel="noreferrer">Stapply Jobs snapshot</a></p>}
            {job.provider === "himalayas" && <p>Source <a href="https://himalayas.app" target="_blank" rel="noreferrer">Himalayas</a></p>}
            {job.provider === "remoteok" && <p>Source <a href="https://remoteok.com" target="_blank" rel="noreferrer">Remote OK</a></p>}
            {job.provider === "arbeitnow" && <p>Source <a href={job.board === "arbeitnow:uk" ? "https://www.arbeitnow.co.uk" : "https://www.arbeitnow.com"} target="_blank" rel="noreferrer">Arbeitnow</a></p>}
            {job.email && <p className="catalog-email">{job.email} <span className="stage-badge offer">Published application email</span></p>}
          </div>
          <div className="campaign-actions">
            <button className="button secondary compact-button" onClick={() => refer(referralTarget(job.company, job.title, job.url, job.location))}>Prepare referral</button>
            {application ? <button className="button secondary compact-button" onClick={() => prepare(application, job.email)}><Check size={15} /> Prepare outreach</button>
              : <button className="button secondary compact-button" disabled={saving === job.id} onClick={async () => {
                setSaving(job.id);
                try {
                  await save({
                    ...job, date: job.source_date ?? "", dateLabel: job.date_label === "Published" ? "Published" : "Updated", locationSearch: job.location,
                  });
                } finally { setSaving(""); }
              }}><Bookmark size={15} /> Save vacancy</button>}
          </div>
        </article>;
      })}
      {result.cursor && <div className="section-footer">
        <button className="button secondary" disabled={loading} onClick={async () => {
          const signal = request.current?.signal;
          if (!result.cursor || !signal) return;
          setLoading(true);
          setError("");
          try {
            const next = await read<typeof result>("/api/collection/catalog?" + searchParams(result.cursor), { signal });
            if (!signal.aborted) setResult(current => {
              const known = new Set(current.rows.map(row => row.id));
              return { rows: [...current.rows, ...next.rows.filter(row => !known.has(row.id))], cursor: next.cursor };
            });
          } catch (err) { if (!signal.aborted) setError(message(err)); }
          finally { if (!signal.aborted) setLoading(false); }
        }}>{loading ? "Loading…" : "Load more vacancies"}</button>
      </div>}
    </section>
  );
}

function OutreachProgress({ account, signIn }: { account: boolean; signIn: () => void }) {
  const [group, setGroup] = useState("all");
  const [page, setPage] = useState(0);
  const [result, setResult] = useState<Progress | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!account) return;
    const controller = new AbortController();
    const refresh = () => {
      void read<Progress>("/api/collection/pipeline?" + new URLSearchParams({ group, page: String(page) }), { signal: controller.signal })
        .then(data => { setResult(data); setError(""); }).catch(err => { if (!controller.signal.aborted) setError(message(err)); });
    };
    refresh();
    const timer = window.setInterval(refresh, 15000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [account, group, page]);

  if (!account) return <section className="panel"><EmptyState heading="Your outreach progress" detail="Sign in to see the stage and next step for each campaign." action={{ label: "Sign in", onClick: signIn }} /></section>;
  return <section className="panel">
    <header className="section-head"><div><h2>Outreach progress</h2><p>See what has been sent, what is scheduled, and what needs review.</p></div><a className="text-button" href="#campaigns">Campaigns <ArrowUpRight size={15} /></a></header>
    {error && <p role="alert" className="campaign-feedback">{error}</p>}
    {result && <>
      <div className="table-toolbar">
        <select className="stage-filter" aria-label="Campaign progress" value={group} onChange={event => { setGroup(event.target.value); setPage(0); }}>
          <option value="all">All sequences</option><option value="ongoing">Ongoing</option><option value="done">Done</option><option value="review">Needs review</option>
        </select>
        <span className="count-pill">{result.groups.filter(row => row.state === "active" || row.state === "draft").reduce((sum, row) => sum + row.total, 0)} ongoing</span>
        <span className="count-pill">{result.groups.filter(row => isDone(row.state)).reduce((sum, row) => sum + row.total, 0)} done</span>
        <span className="count-pill">{result.groups.filter(row => row.state === "review").reduce((sum, row) => sum + row.total, 0)} need review</span>
      </div>
      {result.rows.map(row => <article key={row.id} className="catalog-row">
        <div><h3>{row.role}</h3><p>{row.company}{row.email && " · " + row.email}</p>{row.detail && <p>{row.detail}</p>}</div>
        <div className="campaign-status"><span className="stage-badge saved">{stageOf(row.state, row.sent_count)}</span>
          <p>{row.sent_count} of 3 sent{row.next_at && " · Next " + stamp(row.next_at)}</p>
        </div>
      </article>)}
      {!result.rows.length && <EmptyState heading="No sequences in this view" />}
      {(page > 0 || result.more) && <div className="section-footer campaign-actions">
        <button className="button secondary compact-button" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button>
        <button className="button secondary compact-button" disabled={!result.more} onClick={() => setPage(page + 1)}>Next</button>
      </div>}
    </>}
  </section>;
}

export function Collection({ applications, account, signIn, save, prepare, draft, refer, referrals, prepareReferrals }: {
  applications: Application[]; account: boolean; signIn: () => void;
  save: (job: Job) => Promise<unknown>; prepare: (app: Application, email?: string) => void;
  draft: (lead: LeadFields) => Promise<void>;
  refer: (target: ReferralTarget) => void;
  referrals: Referral[];
  prepareReferrals: () => Promise<boolean>;
}) {
  const [status, setStatus] = useState<Status | null>(null);
  const [runId, setRunId] = useState("");
  const [view, setView] = useState<"catalog" | "contacts" | "referrals" | "progress">("catalog");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [statusError, setStatusError] = useState("");
  const [adding, setAdding] = useState(false);
  const [sourceList, setSourceList] = useState("");
  const [sourceError, setSourceError] = useState("");
  const [sourceBusy, setSourceBusy] = useState(false);
  const [sourceNote, setSourceNote] = useState("");
  const active = status?.runs.some(run => !run.finished_at) ?? false;

  const refresh = useCallback(async (signal?: AbortSignal) => {
    try {
      const data = await read<Status>("/api/collection?" + new URLSearchParams({ run: runId }), { signal });
      if (!signal?.aborted) {
        setStatus(data);
        setStatusError("");
      }
    } catch (err) { if (!signal?.aborted) setStatusError(message(err)); }
  }, [runId]);

  useEffect(() => {
    const controller = new AbortController();
    void refresh(controller.signal);
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void refresh(controller.signal); }, active ? 4000 : 25000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [refresh, active]);

  async function start(region: ScanScope) {
    if (!account) { signIn(); return; }
    setBusy(true); setError("");
    try {
      const result = await read<{ id: string }>("/api/collection?scope=" + region, { method: "POST" });
      setRunId(result.id);
      await refresh();
    } catch (err) { setError(message(err)); }
    finally { setBusy(false); }
  }

  return <>
    {error && <p role="alert" className="campaign-feedback">{error}</p>}
    {statusError && <p role="alert" className="campaign-feedback">{statusError}</p>}
    {sourceNote && <p role="status" className="campaign-feedback">{sourceNote}</p>}
    {status && <>
      <dl className="stats-grid" aria-label="Collection totals">
        {[
          ["Open vacancies in NCR", status.totals.ncr_open],
          ["Open vacancies in India", status.totals.india_open],
          ["Remote roles open to India", status.totals.remote_india_open],
          ["Overseas roles flagged for sponsorship", status.totals.sponsored_open],
        ].map(([label, value]) => <div className="panel stat-card" key={label}><dt>{label}</dt><dd>{count.format(Number(value))}</dd></div>)}
      </dl>
      <RunPanel status={status} runId={runId} selectRun={setRunId} start={start} busy={busy} />
      <div className="section-tools collection-source-actions"><span className="count-pill">{count.format(status.totals.vacancies)} vacancies across all locations</span>
        {Number.isFinite(status.totals.published_30) && <span className="count-pill">{count.format(status.totals.published_30)} published in the last 30 days</span>}
        <button className="button secondary compact-button" onClick={() => {
        if (!account) signIn();
        else { setAdding(true); setSourceError(""); }
      }}>Add career boards</button></div>
    </>}
    <div className="section-tools collection-switch" aria-label="Collection view">
      <button className="button secondary" aria-pressed={view === "catalog"} onClick={() => setView("catalog")}>Browse vacancies</button>
      <button className="button secondary" aria-pressed={view === "contacts"} onClick={() => setView("contacts")}>Hiring contacts</button>
      <button className="button secondary" aria-pressed={view === "referrals"} onClick={() => setView("referrals")}>Referrals</button>
      <button className="button secondary" aria-pressed={view === "progress"} onClick={() => setView("progress")}>My outreach progress</button>
    </div>
    {view === "catalog"
      ? <Catalog applications={applications} revision={status?.runs.find(run => run.finished_at)?.id} save={save} prepare={prepare} refer={refer} />
      : view === "contacts" ? <HiringContacts save={save} draft={draft} refer={refer} />
      : view === "referrals" ? <Referrals saved={referrals} open={refer} prepare={prepareReferrals} account={account} /> : <OutreachProgress account={account} signIn={signIn} />}
    {adding && <Modal title="Add career boards" description="CSV-style input with one company and public Greenhouse, Ashby, Lever, or SmartRecruiters board URL per line." close={() => setAdding(false)}>
      <form onSubmit={async event => {
        event.preventDefault();
        setSourceError(""); setSourceBusy(true);
        try {
          const response = await read<{ ready: number }>("/api/collection", {
            method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sources: sourceList }),
          });
          setSourceNote(response.ready + " board" + (response.ready === 1 ? "" : "s") + " ready for the next run.");
          setSourceList(""); setAdding(false);
        } catch (err) { setSourceError(message(err)); }
        finally { setSourceBusy(false); }
      }}>
        <div className="form-body">
          <label>Career board list<textarea required autoFocus maxLength={220000} rows={7} placeholder="Employer name, https://jobs.ashbyhq.com/employer" value={sourceList} onChange={event => setSourceList(event.target.value)} /></label>
          {sourceError && <p role="alert" className="inline-error">{sourceError}</p>}
        </div>
        <footer className="modal-footer"><div className="modal-buttons"><button className="button primary" type="submit" disabled={sourceBusy}>Save boards</button></div></footer>
      </form>
    </Modal>}
  </>;
}
