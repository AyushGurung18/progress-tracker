"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { activityStages, designations } from "../lib/application-activity";
import type { ActivityRow } from "../lib/application-activity";
import type { ResumeEntry } from "../lib/campaign-model";
import { Modal } from "./forms";

type Total = Pick<ActivityRow, "designation" | "stage"> & { total: number };
type Activity = { rows: ActivityRow[]; totals: Total[]; more: boolean; resumes?: Pick<ResumeEntry, "kind" | "filename">[] };
type Scan = { checked: number; ready: number; closed: number; needsInput: number; unverified: number; more: boolean };
const timestamp = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata",
});
const day = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });
const number = new Intl.NumberFormat("en-IN");

async function updateActivity(input: object) {
  const response = await fetch("/api/application-activity", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Could not update application activity.");
  return data;
}

function applicationLink(address: string) {
  const url = new URL(address);
  if (/^jobs(?:\.eu)?\.lever\.co$/.test(url.hostname) && !/\/apply\/?$/.test(url.pathname)) {
    url.pathname = url.pathname.replace(/\/$/, "") + "/apply";
  }
  if (url.hostname === "jobs.ashbyhq.com" && !/\/application\/?$/.test(url.pathname)) {
    url.pathname = url.pathname.replace(/\/$/, "") + "/application";
  }
  return url.href;
}

export function ApplicationActivity({ account, signIn }: { account: boolean; signIn: () => void }) {
  const [stage, setStage] = useState("");
  const [designation, setDesignation] = useState("");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [result, setResult] = useState<Activity>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [scan, setScan] = useState<Scan>();
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState("");
  const [submission, setSubmission] = useState<ActivityRow>();
  const [receipt, setReceipt] = useState("");
  const [recording, setRecording] = useState(false);
  const [receiptError, setReceiptError] = useState("");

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
  }, [account, stage, designation, search, page, revision]);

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

  async function scanQueue() {
    setScanning(true);
    setScanError("");
    const total: Scan = { checked: 0, ready: 0, closed: 0, needsInput: 0, unverified: 0, more: true };
    setScan(total);
    try {
      for (let batch = 0; batch < 6 && total.more; batch++) {
        const next: Scan = await updateActivity({ action: "scan" });
        total.checked += next.checked;
        total.ready += next.ready;
        total.closed += next.closed;
        total.needsInput += next.needsInput;
        total.unverified += next.unverified;
        total.more = next.more;
        setScan({ ...total });
      }
      if (total.ready) selectStage("Ready");
    } catch (reason) {
      setScanError(reason instanceof Error ? reason.message : "Could not finish checking the queue.");
    } finally {
      setScanning(false);
      setRevision(current => current + 1);
    }
  }

  async function saveSubmission() {
    if (!submission) return;
    setRecording(true);
    setReceiptError("");
    try {
      await updateActivity({ action: "record-submission", url: submission.url, role: submission.role, receipt });
      setSubmission(undefined);
      setRevision(current => current + 1);
    } catch (reason) {
      setReceiptError(reason instanceof Error ? reason.message : "Could not record the receipt.");
    } finally {
      setRecording(false);
    }
  }

  return <section className="panel">
    <header className="section-head">
      <div className="campaign-actions">
        {result && ["Ready", "Submitted", "Needs input", "Unconfirmed", "Queued", "Deferred"].map(value => {
          const count = result.totals.filter(row => row.stage === value && (!designation || row.designation === designation))
            .reduce((sum, row) => sum + row.total, 0);
          return <button className="button secondary compact-button" key={value}
            aria-pressed={stage === value} onClick={() => selectStage(stage === value ? "" : value)}>
            {value} <strong>{number.format(count)}</strong>
          </button>;
        })}
      </div>
      <button className="button secondary compact-button" type="button" disabled={scanning} onClick={() => void scanQueue()}>
        {scanning ? "Checking queue…" : "Check job queue"}
      </button>
    </header>
    {scan && <p role="status" className="form-detail">
      {number.format(scan.checked)} checked · {number.format(scan.ready)} active · {number.format(scan.closed)} closed
      {" · "}{number.format(scan.needsInput)} need input · {number.format(scan.unverified)} unverified
      {!scanning && !scanError && scan.more ? " · More checks available" : ""}
    </p>}
    {scanError && <p role="alert" className="form-detail">{scanError}</p>}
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
    {!loading && !error && result?.rows.map(row => {
      const kind = row.designation === "AI Engineering" ? "AI" : row.designation;
      const resume = result.resumes?.find(item => item.kind === kind) ?? result.resumes?.find(item => item.kind === "Master");
      return <article className="catalog-row" key={row.url + "|" + row.role}>
      <div>
        <h3>{row.employer} · {row.role}</h3>
        <p>{[row.designation, row.location].filter(Boolean).join(" · ")}</p>
        {row.recipient && <p>Recipient {row.recipient}</p>}
        {row.submitted_at && <p>Submitted {timestamp.format(new Date(row.submitted_at))} IST</p>}
        {row.receipt && <p>{row.receipt}</p>}
        {row.stage === "Ready" && <p>{resume
          ? (resume.kind === "Master" ? "Master fallback · " : "Résumé · ") + resume.filename
          : "Upload a matching résumé in the Campaigns Résumé Library to download it here."}</p>}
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
        <a className="button secondary compact-button" href={row.stage === "Ready" ? applicationLink(row.url) : row.url} target="_blank" rel="noreferrer">
          {row.stage === "Ready" ? "Open application" : "Open vacancy"} <ArrowUpRight size={14} />
        </a>
        {row.stage === "Ready" && resume && <a className="button secondary compact-button"
          href={"/api/application-activity?" + new URLSearchParams({ resume: kind })}>Download résumé</a>}
        {(row.stage === "Ready" || row.stage === "Queued" || row.stage === "Unconfirmed") &&
          <button className="button secondary compact-button" type="button" onClick={() => {
            setReceipt("");
            setReceiptError("");
            setSubmission(row);
          }}>Record receipt</button>}
      </div>
      </article>;
    })}
    {!loading && !error && result && (page > 0 || result.more) && <div className="section-footer">
      <button className="button secondary compact-button" disabled={page === 0} onClick={() => changePage(page - 1)}>Previous</button>
      <span>Page {page + 1}</span>
      <button className="button secondary compact-button" disabled={!result.more} onClick={() => changePage(page + 1)}>Next</button>
    </div>}
    {submission && <Modal title="Record submission" description={submission.role + " · " + submission.employer} close={() => {
      if (!recording) setSubmission(undefined);
    }}>
      <form onSubmit={event => { event.preventDefault(); void saveSubmission(); }}>
        <div className="form-body">
          <label>Employer confirmation<textarea required rows={3} maxLength={1000} value={receipt}
            onChange={event => setReceipt(event.target.value)} placeholder="Confirmation message or application reference" /></label>
          {receiptError && <p role="alert" className="inline-error">{receiptError}</p>}
        </div>
        <footer className="modal-footer"><div className="modal-buttons">
          <button type="button" className="button secondary" disabled={recording} onClick={() => setSubmission(undefined)}>Cancel</button>
          <button type="submit" className="button primary" disabled={recording || !receipt.trim()}>{recording ? "Recording…" : "Record submission"}</button>
        </div></footer>
      </form>
    </Modal>}
  </section>;
}
