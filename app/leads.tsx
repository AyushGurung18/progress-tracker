"use client";

import Papa from "papaparse";
import { ArrowUpRight, Clipboard, Mail, Search, Upload } from "lucide-react";
import { useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { cleanEmail, emptyLead, initialDraft, leadFieldLimits, leadStages, mailLink } from "../lib/outreach";
import type { Lead, LeadFields, LeadStage } from "../lib/outreach";
import type { Profile } from "../lib/tracker";
import { displayDate } from "../lib/tracker";
import { Modal } from "./forms";
import { EmptyState } from "./overview";

function isDue(lead: Lead, today: string) {
  return lead.stage === "Sent" && Boolean(lead.followUpOn && lead.followUpOn <= today);
}

function readCampaign(text: string, campaign: string) {
  const parsed = Papa.parse<Record<string, string>>(text, {
    header: true, skipEmptyLines: "greedy",
    transformHeader: header => header.trim().toLowerCase().replace(/[^a-z0-9]+/g, ""),
  });
  const emailKeys = ["email", "emailaddress", "workemail", "businessemail", "primaryemail"];
  if (!parsed.meta.fields?.some(key => emailKeys.includes(key))) throw new Error("Add an Email, Work Email, or Email Address column.");
  if (parsed.errors.some(error => error.type === "Quotes")) throw new Error("The file contains an unclosed quoted field.");

  const leads: LeadFields[] = [];
  let invalid = 0;
  for (const row of parsed.data) {
    const get = (...fields: string[]) => fields.map(field => typeof row[field] === "string" ? row[field].trim() : "").find(Boolean) ?? "";
    const email = emailKeys.map(field => cleanEmail(get(field))).find(Boolean);
    if (!email) {
      invalid++;
      continue;
    }
    leads.push({
      ...emptyLead(campaign),
      name: (get("name", "fullname", "contactname") || [get("firstname"), get("lastname")].filter(Boolean).join(" ")).slice(0, 120),
      company: get("company", "companyname", "organization", "firm", "employer").slice(0, 120),
      role: get("role", "jobtitle", "title", "position").slice(0, 120),
      email,
      campaign: (get("campaign", "campaignname") || campaign).slice(0, 120),
      source: get("emailsourceurl", "sourceurl", "source", "url").slice(0, 400),
      notes: get("notes", "note").slice(0, 6000),
      subject: get("subject", "emailsubject").slice(0, 180),
      message: get("message", "emailbody", "body", "draft").slice(0, 6000),
    });
  }
  return { leads, invalid };
}

export function Leads({ leads, today, add, open, compose, importLeads, refer }: {
  leads: Lead[];
  today: string;
  add: () => void;
  open: (lead: Lead) => void;
  compose: (lead: Lead) => void;
  refer: (lead: Lead) => void;
  importLeads: (rows: LeadFields[]) => Promise<boolean>;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [campaign, setCampaign] = useState("");
  const [stage, setStage] = useState("");
  const [dueOnly, setDueOnly] = useState(false);
  const [error, setError] = useState("");
  const [review, setReview] = useState<{ leads: LeadFields[]; invalid: number; filename: string } | null>(null);
  const [importing, setImporting] = useState(false);
  const due = leads.filter(lead => isDue(lead, today)).length;
  const campaigns = [...new Set(leads.map(lead => lead.campaign).filter(Boolean))].sort();
  const keyword = query.trim().toLowerCase();
  const filtered = leads.filter(lead =>
    (!campaign || lead.campaign === campaign) && (!stage || lead.stage === stage) &&
    (!dueOnly || isDue(lead, today)) &&
    [lead.name, lead.company, lead.role, lead.email].some(value => value.toLowerCase().includes(keyword)));
  const knownEmails = new Set(leads.map(lead => cleanEmail(lead.email)));
  const fresh = (review?.leads ?? []).filter(lead => {
    if (knownEmails.has(lead.email)) return false;
    knownEmails.add(lead.email);
    return true;
  });

  async function loadFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError("");
    if (file.size > 2_000_000) {
      setError("Select a CSV or TSV under 2 MB.");
      return;
    }
    try {
      const data = readCampaign(await file.text(), file.name.replace(/\.[^.]+$/, "").slice(0, 120));
      setReview({ ...data, filename: file.name });
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not read the campaign file.");
    }
  }

  return (
    <>
      <div className="section-tools">
        <button className="button secondary" onClick={() => fileInput.current?.click()}><Upload size={16} /> Import campaign CSV</button>
        <input type="file" ref={fileInput} hidden accept=".csv,.tsv,text/csv,text/tab-separated-values" onChange={loadFile} />
        {due > 0 && <button className="button secondary" aria-pressed={dueOnly} onClick={() => setDueOnly(!dueOnly)}>{due} {due === 1 ? "follow-up" : "follow-ups"} due</button>}
      </div>
      {error && <p role="alert" className="storage-error">{error}</p>}
      <section className="panel application-list" aria-label="Outreach leads">
        <div className="table-toolbar">
          <label className="search-field"><Search size={17} /><span className="sr-only">Search leads</span><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Name, company, or email" /></label>
          <select className="stage-filter" aria-label="Filter by campaign" value={campaign} onChange={event => setCampaign(event.target.value)}>
            <option value="">All campaigns</option>
            {campaigns.map(value => <option key={value}>{value}</option>)}
          </select>
          <select className="stage-filter" aria-label="Filter leads by status" value={stage} onChange={event => setStage(event.target.value)}>
            <option value="">All statuses</option>
            {leadStages.map(value => <option key={value}>{value}</option>)}
          </select>
          <span className="result-count">{filtered.length} {filtered.length === 1 ? "lead" : "leads"}</span>
        </div>
        {filtered.length ? (
          <div className="lead-list">
            {filtered.map(lead => (
              <div className="lead-row" key={lead.id}>
                <button className="lead-person" onClick={() => open(lead)}>
                  <strong>{lead.name || lead.company || lead.email}</strong>
                  <span>{[lead.role, lead.company].filter(Boolean).join(" · ")}</span>
                  <span>{lead.email}</span>
                </button>
                <div className="lead-campaign">{lead.campaign || "—"}</div>
                <div className="lead-status">
                  <span className={"stage-badge " + (lead.stage === "Replied" ? "offer" : lead.stage === "Sent" ? "applied" : "saved")}>{lead.stage}</span>
                  {lead.stage === "Sent" && lead.followUpOn && (
                    <span className={isDue(lead, today) ? "due-badge" : "lead-date"}>Follow-up {displayDate(lead.followUpOn)}</span>
                  )}
                </div>
                {lead.stage !== "Do not contact" && lead.stage !== "Closed" &&
                  <div className="campaign-actions">
                    <button className="button secondary compact-button" onClick={() => compose(lead)}><Mail size={15} /> Draft email</button>
                    {lead.company && <button className="button secondary compact-button" onClick={() => refer(lead)}>Prepare referral</button>}
                  </div>}
              </div>
            ))}
          </div>
        ) : (
          <EmptyState heading={leads.length ? "No matching leads" : "No outreach leads yet"}
            detail={leads.length ? "Try a different campaign, status, or search." : "Import a campaign export with an email column or add a contact manually."}
            action={leads.length ? undefined : { label: "Add lead", onClick: add }} />
        )}
      </section>
      {review && (
        <Modal title="Review campaign import" description={review.filename} close={() => { if (!importing) setReview(null); }}>
          <div className="form-body">
            <p>{fresh.length} new {fresh.length === 1 ? "contact" : "contacts"} · {review.leads.length - fresh.length} {(review.leads.length - fresh.length) === 1 ? "duplicate" : "duplicates"} · {review.invalid} without a valid email</p>
            {fresh.length > 0 && <ul className="import-preview">{fresh.slice(0, 6).map(lead => <li key={lead.email}>{lead.name || lead.company || lead.email} <span>{lead.email}</span></li>)}</ul>}
          </div>
          <footer className="modal-footer">
            <div className="modal-buttons">
              <button className="button secondary" disabled={importing} onClick={() => setReview(null)}>Cancel</button>
              <button className="button primary" disabled={importing || !fresh.length} onClick={async () => {
                setImporting(true);
                const saved = await importLeads(fresh);
                setImporting(false);
                if (saved) setReview(null);
              }}>{importing ? "Importing…" : "Import contacts"}</button>
            </div>
          </footer>
        </Modal>
      )}
    </>
  );
}

export function LeadEditor({ lead, today, close, save, remove }: {
  lead?: Lead;
  today: string;
  close: () => void;
  save: (fields: LeadFields) => Promise<boolean>;
  remove?: () => Promise<void>;
}) {
  const [stage, setStage] = useState<LeadStage>(lead?.stage ?? "New");
  const [busy, setBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [error, setError] = useState("");
  const initial = lead ?? emptyLead();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? "").trim();
    const email = cleanEmail(value("email"));
    if (!email) {
      setError("Enter one valid email address.");
      return;
    }
    setBusy(true);
    setError("");
    const saved = await save({
      ...initial, name: value("name"), company: value("company"), role: value("role"), email,
      campaign: value("campaign"), source: value("source"), notes: value("notes"), stage,
      contactedOn: value("contactedOn") || (stage === "Sent" || stage === "Replied" ? today : ""),
      followUpOn: value("followUpOn"),
    });
    setBusy(false);
    if (saved) close();
    else setError("Could not save this lead. Check for an existing contact with that email.");
  }

  return (
    <Modal title={lead ? "Edit lead" : "Add lead"} close={close}>
      <form onSubmit={submit}>
        <div className="form-body">
          <div className="form-grid">
            <label>Name<input autoFocus name="name" maxLength={leadFieldLimits.name} defaultValue={initial.name} /></label>
            <label>Company<input name="company" maxLength={leadFieldLimits.company} defaultValue={initial.company} /></label>
            <label>Email<input name="email" type="email" required maxLength={leadFieldLimits.email} defaultValue={initial.email} /></label>
            <label>Role<input name="role" maxLength={leadFieldLimits.role} defaultValue={initial.role} /></label>
            <label>Campaign<input name="campaign" maxLength={leadFieldLimits.campaign} defaultValue={initial.campaign} /></label>
            <label>Status<select value={stage} onChange={event => setStage(event.target.value as LeadStage)}>{leadStages.map(option => <option key={option}>{option}</option>)}</select></label>
            <label>Last contacted<input name="contactedOn" type="date" max={today} defaultValue={initial.contactedOn} /></label>
            <label>Follow-up date<input name="followUpOn" type="date" defaultValue={initial.followUpOn} /></label>
          </div>
          <label>Source<input name="source" maxLength={leadFieldLimits.source} defaultValue={initial.source} placeholder="Where you found the contact" /></label>
          <label>Notes<textarea name="notes" maxLength={leadFieldLimits.notes} rows={3} defaultValue={initial.notes} /></label>
          {error && <p role="alert" className="inline-error">{error}</p>}
        </div>
        <footer className="modal-footer">
          {remove && (
            <button type="button" className="text-button danger" disabled={busy} onClick={async () => {
              if (!confirmRemove) { setConfirmRemove(true); return; }
              setBusy(true);
              await remove();
              setBusy(false);
            }}>{confirmRemove ? "Confirm delete" : "Delete lead"}</button>
          )}
          <div className="modal-buttons"><button className="button primary" disabled={busy} type="submit">{busy ? "Saving…" : "Save lead"}</button></div>
        </footer>
      </form>
    </Modal>
  );
}

export function OutreachDraft({ lead, profile, close, save }: {
  lead: Lead;
  profile: Profile;
  close: () => void;
  save: (subject: string, message: string) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState(() => initialDraft(lead, profile.targetRole, profile.name));
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const link = mailLink(lead.email, draft.subject, draft.message);
  return (
    <Modal title="Draft outreach email" description={lead.email} close={close}>
      <form onSubmit={async event => {
        event.preventDefault();
        setBusy(true);
        setStatus(await save(draft.subject.trim(), draft.message.trim()) ? "Draft saved." : "Could not save this draft.");
        setBusy(false);
      }}>
        <div className="form-body">
          <label>Subject<input autoFocus value={draft.subject} onChange={event => setDraft({ ...draft, subject: event.target.value })} maxLength={leadFieldLimits.subject} required /></label>
          <label>Message<textarea value={draft.message} onChange={event => setDraft({ ...draft, message: event.target.value })} maxLength={leadFieldLimits.message} rows={9} required /></label>
          <p className="form-detail">Review the draft in your mail app before sending. Update the lead to Sent afterward.</p>
          {status && <p role="status">{status}</p>}
        </div>
        <footer className="modal-footer draft-actions">
          <button type="button" className="button secondary" onClick={async () => {
            try { await navigator.clipboard.writeText(draft.subject + "\n\n" + draft.message); setStatus("Draft copied."); }
            catch { setStatus("Could not copy the draft."); }
          }}><Clipboard size={15} /> Copy draft</button>
          <div className="modal-buttons">
            <button className="button secondary" type="submit" disabled={busy}>Save draft</button>
            {link && <a className="button primary" href={link}>Open mail app <ArrowUpRight size={15} /></a>}
          </div>
        </footer>
      </form>
    </Modal>
  );
}
