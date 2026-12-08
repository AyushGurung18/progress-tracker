"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { activityStages, designations } from "../lib/application-activity";
import type { ActivityRow } from "../lib/application-activity";

type Total = Pick<ActivityRow, "designation" | "stage"> & { total: number };
type Activity = { rows: ActivityRow[]; totals: Total[]; more: boolean };
const timestamp = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata",
});
const day = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });
const number = new Intl.NumberFormat("en-IN");

export function ApplicationActivity({ account, signIn }: { account: boolean; signIn: () => void }) {
  const [stage, setStage] = useState("");
  const [designation, setDesignation] = useState("");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [result, setResult] = useState<Activity>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!account) return;
    const abort = new AbortController();
    const params = new URLSearchParams({ stage, designation, q: search, page: String(page) });
    fetch("/api/application-activity?" + params, { signal: abort.signal, cache: "no-store" })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Could not load application activity.");
        setResult(data);
        setError("");
      }).catch(error => {
        if (!abort.signal.aborted) setError(error.message);
      }).finally(() => { if (!abort.signal.aborted) setLoading(false); });
    return () => abort.abort();
  }, [account, stage, designation, search, page]);

  if (!account) return <section className="panel section-head">
    <div><h2>Application activity is private</h2><p>Sign in with your verified application email to view your queue and submission records.</p></div>
    <button className="button primary" onClick={signIn}>Sign in</button>
  </section>;

  function changePage(next: number) { setLoading(true); setPage(next); }
  function selectStage(next: string) {
    if (next !== stage || page) setLoading(true);
    setStage(next);
    setPage(0);
  }

  return <section className="panel">
    {result && <header className="section-head">
      <div className="campaign-actions">
        {["Submitted", "Needs input", "Unconfirmed", "Queued", "Deferred"].map(value => {
          const count = result.totals.filter(row => row.stage === value && (!designation || row.designation === designation))
            .reduce((sum, row) => sum + row.total, 0);
          return <button className="button secondary compact-button" key={value}
            aria-pressed={stage === value} onClick={() => selectStage(stage === value ? "" : value)}>
            {value} <strong>{number.format(count)}</strong>
          </button>;
        })}
      </div>
    </header>}
    <form className="table-toolbar" onSubmit={event => {
      event.preventDefault();
      if (query.trim() !== search || page) setLoading(true);
      setSearch(query.trim());
      setPage(0);
    }}>
      <label className="search-field"><span className="sr-only">Search application activity</span>
        <input type="search" placeholder="Employer, role, or recipient" value={query} maxLength={120} onChange={event => setQuery(event.target.value)} />
      </label>
      <button className="button secondary compact-button">Search</button>
      <select className="stage-filter" aria-label="Designation" value={designation} onChange={event => {
        setDesignation(event.target.value); changePage(0);
      }}>
        <option value="">All designations</option>
        {designations.map(value => <option key={value}>{value}</option>)}
      </select>
      <select className="stage-filter" aria-label="Application activity stage" value={stage} onChange={event => selectStage(event.target.value)}>
        <option value="">All stages</option>
        {activityStages.map(value => <option key={value}>{value}</option>)}
      </select>
    </form>
    {loading && <p role="status" className="form-detail">Loading application activity…</p>}
    {error && <p role="alert" className="form-detail">{error}</p>}
    {!loading && !error && !result?.rows.length && <p className="form-detail">No matching activity.</p>}
    {!loading && !error && result?.rows.map(row => <article className="catalog-row" key={row.url + "|" + row.role}>
      <div>
        <h3>{row.employer} · {row.role}</h3>
        <p>{[row.designation, row.location].filter(Boolean).join(" · ")}</p>
        {row.recipient && <p>Recipient {row.recipient}</p>}
        {row.submitted_at && <p>Submitted {timestamp.format(new Date(row.submitted_at))} IST</p>}
        {row.receipt && <p>{row.receipt}</p>}
        {row.follow_up_on && <p>Follow-up {day.format(new Date(row.follow_up_on + "T12:00:00Z"))}</p>}
        {!!row.history.length && <details><summary>Submission details</summary>
          {row.channel && <p>{row.channel}</p>}
          {row.materials && <p>{row.materials}</p>}
          {row.history.map(event => <p key={event.time + event.stage}>
            {timestamp.format(new Date(event.time))} IST · {event.stage}{event.detail && " · " + event.detail}
          </p>)}
        </details>}
      </div>
      <div className="campaign-actions">
        <span className={"stage-badge " + (row.stage === "Submitted" ? "applied" : row.stage === "Queued" ? "saved" : "screening")}>{row.stage}</span>
        <a className="button secondary compact-button" href={row.url} target="_blank" rel="noreferrer">Open vacancy <ArrowUpRight size={14} /></a>
      </div>
    </article>)}
    {!loading && !error && result && (page > 0 || result.more) && <div className="section-footer">
      <button className="button secondary compact-button" disabled={page === 0} onClick={() => changePage(page - 1)}>Previous</button>
      <span>Page {page + 1}</span>
      <button className="button secondary compact-button" disabled={!result.more} onClick={() => changePage(page + 1)}>Next</button>
    </div>}
  </section>;
}
