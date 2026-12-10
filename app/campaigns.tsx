"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { ArrowUpRight, FileText, Mail, Plus, Search } from "lucide-react";
import { campaignStatus, guessEmails, initialDraft, resumeKinds, roleKind, roleKinds } from "../lib/campaign-model";
import type { Campaign, Draft, ResumeEntry, ResumeKind, RoleKind } from "../lib/campaign-model";
import type { Lead } from "../lib/outreach";
import type { Application } from "../lib/tracker";
import { Modal } from "./forms";
import { EmptyState } from "./overview";

type Data = {
  campaigns: Campaign[];
  resumes: ResumeEntry[];
  mailbox: string;
  gmailConfigured: boolean;
  aiConfigured: boolean;
  hunterConfigured: boolean;
  gmailPush: boolean;
  hosted: boolean;
  campaignSchedulerConfigured: boolean;
};

const gmailFeedback = new Map([
  ["connected", "Gmail connected."],
  ["cancelled", "Gmail connection was cancelled. Select Connect Gmail to try again."],
  ["expired", "The Gmail connection request expired. Start again from Campaigns."],
  ["permissions", "Allow both Gmail permissions to send messages and check replies."],
  ["session", "Sign in to Shortlist again to finish connecting Gmail."],
  ["mailbox-conflict", "Disconnect the current Gmail account or wait for its current check to finish."],
  ["mailbox-in-use", "This Gmail address is already connected to another Shortlist workspace."],
]);

async function request(data?: object | FormData): Promise<any> {
  const form = data instanceof FormData;
  const response = await fetch("/api/campaigns", data ? {
    method: "POST", cache: "no-store", headers: form ? undefined : { "Content-Type": "application/json" },
    body: form ? data : JSON.stringify(data),
  } : { cache: "no-store" });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Could not complete the request.");
  return result;
}

function reason(error: unknown) {
  return error instanceof Error ? error.message : "Could not complete the request.";
}

function resumeFor(resumes: ResumeEntry[], draft: Draft) {
  return resumes.find(item => item.kind === draft.kind && item.filename) ?? resumes.find(item => item.kind === "Master" && item.filename);
}

function scheduleTime(campaign: Campaign) {
  if (!campaign.next_at) return "";
  return new Intl.DateTimeFormat(undefined, {
    timeZone: campaign.draft.timezone, month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short",
  }).format(new Date(campaign.next_at));
}

function Editor({ campaign, seed, seedEmail, contacts, data, close, saved }: {
  campaign?: Campaign; seed?: Application; seedEmail: string; contacts: Lead[]; data: Data; close: () => void; saved: () => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => campaign?.draft ?? {
    ...initialDraft, ...(seed ? {
      applicationId: seed.id, company: seed.company, role: seed.role, url: seed.url,
      kind: roleKind(seed.role), email: seedEmail,
    } : {}),
  });
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [emails, setEmails] = useState<string[]>([]);
  const [roleTypeChosen, setRoleTypeChosen] = useState(Boolean(campaign));
  const update = <K extends keyof Draft>(field: K, value: Draft[K]) => setDraft(current => ({ ...current, [field]: value }));
  const field = (name: keyof Draft) => ({
    value: String(draft[name]), onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => update(name, event.target.value),
  });
  const attachment = resumeFor(data.resumes, draft);
  const guessed = guessEmails(draft.name, draft.domain);
  const lookup = "https://www.google.com/search?" + new URLSearchParams({ q: 'site:linkedin.com/in (recruiter OR "engineering manager" OR "talent acquisition") "' + draft.company + '"' });

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setStatus("");
    try { await action(); } catch (error) { setStatus(reason(error)); }
    finally { setBusy(false); }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    await run(async () => {
      await request({ action: "save", draft, id: campaign?.id });
      saved();
    });
  }

  async function importDetails() {
    await run(async () => {
      const parsed = await request({ action: "import", url: draft.url, description: draft.description });
      setDraft(current => ({
        ...current, role: parsed.role || current.role, company: parsed.company || current.company,
        domain: parsed.domain || current.domain, description: parsed.description, skills: parsed.skills || current.skills,
        painPoints: parsed.painPoints || current.painPoints, kind: parsed.role && !roleTypeChosen ? parsed.kind : current.kind,
      }));
      setEmails(parsed.contactEmails ?? []);
      setStatus("Vacancy details extracted. Review the fields before using them.");
    });
  }

  async function generate(ai: boolean) {
    await run(async () => {
      const { subject, opening, bump, valueAdd, method } = await request({ action: "messages", draft, ai });
      setDraft(current => ({ ...current, subject, opening, bump, valueAdd }));
      setStatus(method + " ready for review.");
    });
  }

  function chooseEmail(email: string) {
    setDraft(current => ({ ...current, email, emailConfirmed: false }));
    setStatus("");
  }

  return (
    <Modal title={campaign ? "Edit vacancy and sequence" : "Add vacancy"} close={close}>
      <form onSubmit={save}>
        <div className="form-body">
          <fieldset className="campaign-section">
            <legend>Vacancy</legend>
            <label>Job post URL<input {...field("url")} type="url" maxLength={2048} placeholder="https://company.example/jobs/..." /></label>
            <label>Job description<textarea {...field("description")} rows={5} maxLength={20000} placeholder="Paste the job description or import it from the URL." /></label>
            <button type="button" className="button secondary compact-button" disabled={busy} onClick={importDetails}>Extract vacancy details</button>
            <div className="form-grid">
              <label>Company<input {...field("company")} required maxLength={120} /></label>
              <label>Role title<input value={draft.role} onChange={event => {
                const role = event.target.value;
                setDraft(current => ({ ...current, role, kind: roleTypeChosen ? current.kind : roleKind(role) }));
              }} required maxLength={120} /></label>
              <label>Role type<select value={draft.kind} onChange={event => {
                setRoleTypeChosen(true);
                update("kind", event.target.value as RoleKind);
              }}>{roleKinds.map(kind => <option key={kind}>{kind}</option>)}</select></label>
              <label>Company time zone<input {...field("timezone")} required list="company-timezones" maxLength={80} /></label>
            </div>
            <datalist id="company-timezones">
              {["Asia/Kolkata","America/New_York","America/Los_Angeles","America/Chicago","Europe/London","Europe/Berlin","Asia/Singapore","Australia/Sydney"].map(zone => <option key={zone} value={zone} />)}
            </datalist>
            <label>Required skills<input {...field("skills")} maxLength={750} /></label>
            <label>Team priorities and pain points<textarea {...field("painPoints")} rows={3} maxLength={2000} /></label>
          </fieldset>

          <fieldset className="campaign-section">
            <legend>Hiring contact</legend>
            <div className="section-tools">
              {draft.company && <a className="button secondary compact-button" target="_blank" rel="noopener noreferrer" href={lookup}><Search size={14} /> Find on LinkedIn <ArrowUpRight size={13} /></a>}
              {contacts.length > 0 && <select className="stage-filter" aria-label="Use saved contact" defaultValue="" onChange={event => {
                const contact = contacts.find(item => item.id === event.target.value);
                if (contact) setDraft(current => ({ ...current, name: contact.name, contactRole: contact.role, email: contact.email, emailConfirmed: false }));
              }}>
                <option value="">Use saved contact</option>
                {contacts.filter(lead => lead.stage !== "Do not contact").map(lead => <option key={lead.id} value={lead.id}>{lead.name || lead.email} · {lead.company}</option>)}
              </select>}
            </div>
            <div className="form-grid">
              <label>Contact name<input {...field("name")} maxLength={120} /></label>
              <label>Contact role<input {...field("contactRole")} maxLength={120} placeholder="Recruiter or engineering manager" /></label>
              <label>LinkedIn profile<input {...field("linkedin")} type="url" maxLength={2048} /></label>
              <label>Company email domain<input {...field("domain")} maxLength={253} placeholder="company.com" /></label>
            </div>
            <label>Email address<input type="email" value={draft.email} onChange={event => chooseEmail(event.target.value)} maxLength={254} /></label>
            {(guessed.length > 0 || emails.length > 0) && <div>
              <p className="form-detail">Select an address to check</p>
              <div className="section-tools address-options">
                {[...new Set([...emails, ...guessed])].map(email => <button type="button" className="button secondary compact-button" key={email} onClick={() => chooseEmail(email)}>{email}</button>)}
              </div>
            </div>}
            <div className="section-tools">
              <button type="button" className="button secondary compact-button" disabled={busy || !draft.email} onClick={() => run(async () => {
                const outcome = await request({ action: "verify", email: draft.email });
                if (outcome.verified) update("emailConfirmed", true);
                setStatus(outcome.status);
              })}>{data.hunterConfigured ? "Verify with Hunter" : "Check mail domain"}</button>
              <label className="inline-check"><input type="checkbox" checked={draft.emailConfirmed} onChange={event => update("emailConfirmed", event.target.checked)} /> I’ve confirmed this address</label>
            </div>
          </fieldset>

          <fieldset className="campaign-section">
            <legend>Three-message sequence</legend>
            <div className="section-tools">
              <button type="button" className="button secondary compact-button" disabled={busy} onClick={() => generate(false)}>Draft from résumé</button>
              {data.aiConfigured && <button type="button" className="button secondary compact-button" disabled={busy} onClick={() => generate(true)}>Generate AI hook</button>}
            </div>
            <label>Subject<input {...field("subject")} maxLength={180} /></label>
            <label>Day 1 · Opening email<textarea {...field("opening")} rows={6} maxLength={6000} /></label>
            <label>Day 4 · Short follow-up<textarea {...field("bump")} rows={4} maxLength={6000} /></label>
            <label>Day 9 · Value-add follow-up<textarea {...field("valueAdd")} rows={4} maxLength={6000} /></label>
            <label className="inline-check"><input type="checkbox" checked={draft.attachResume} onChange={event => update("attachResume", event.target.checked)} /> Attach résumé to the opening email</label>
            {draft.attachResume && <p className="form-detail">{attachment
              ? attachment.kind === "Master" ? "Master fallback · " + attachment.filename : attachment.kind + " résumé · " + attachment.filename
              : "Upload a matching PDF or master résumé in Résumé library."}</p>}
          </fieldset>
          {status && <p role="status" className="campaign-feedback">{status}</p>}
        </div>
        <footer className="modal-footer">
          <div className="modal-buttons">
            <button type="button" className="button secondary" onClick={close}>Cancel</button>
            <button className="button primary" disabled={busy} type="submit">{busy ? "Working…" : "Save vacancy"}</button>
          </div>
        </footer>
      </form>
    </Modal>
  );
}

function ResumeLibrary({ resumes, close, saved }: { resumes: ResumeEntry[]; close: () => void; saved: () => void }) {
  const [kind, setKind] = useState<ResumeKind>("Master");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const old = resumes.find(item => item.kind === kind);
  return (
    <Modal title="Résumé library" description="Save a master résumé and optional role-specific PDFs, pitches, and portfolio links." close={close}>
      <form key={kind} onSubmit={async event => {
        event.preventDefault();
        setBusy(true);
        const form = new FormData(event.currentTarget);
        try {
          await request(form);
          saved();
        } catch (error) { setStatus(reason(error)); }
        finally { setBusy(false); }
      }}>
        <div className="form-body">
          <label>Résumé type<select name="kind" value={kind} onChange={event => { setKind(event.target.value as ResumeKind); setStatus(""); }}>
            {resumeKinds.map(item => <option key={item}>{item}</option>)}
          </select></label>
          <label>Résumé PDF<input type="file" name="pdf" accept=".pdf,application/pdf" /></label>
          {old?.filename && <p className="form-detail">Saved PDF {old.filename}</p>}
          <label>Résumé text<textarea name="resume" rows={5} maxLength={24000} placeholder={old?.has_text ? "Résumé text saved. Enter text here to replace it." : "Optional when the uploaded PDF contains text."} /></label>
          <label>Pitch snippet<textarea name="pitch" rows={4} maxLength={1400} defaultValue={old?.pitch} placeholder="One verifiable project or result relevant to this role type." /></label>
          <label>Portfolio link<input type="url" name="portfolio" maxLength={2048} defaultValue={old?.portfolio} placeholder="https://" /></label>
          {status && <p role="alert" className="inline-error">{status}</p>}
        </div>
        <footer className="modal-footer"><div className="modal-buttons"><button className="button primary" type="submit" disabled={busy}>{busy ? "Saving…" : "Save résumé and snippet"}</button></div></footer>
      </form>
    </Modal>
  );
}

export function Campaigns({ account, signIn, seed, seedEmail, consumeSeed, contacts }: {
  account: boolean; signIn: () => void; seed: Application | null; seedEmail: string; consumeSeed: () => void; contacts: Lead[];
}) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [editor, setEditor] = useState<"new" | "library" | Campaign | null>(null);
  const [review, setReview] = useState<Campaign | null>(null);
  const [approved, setApproved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");

  async function refresh() {
    try { setData(await request()); setError(""); }
    catch (error) { setError(reason(error)); }
  }

  useEffect(() => {
    if (!account) return;
    void refresh();
    const timer = window.setInterval(refresh, 30_000);
    return () => window.clearInterval(timer);
  }, [account]);

  useEffect(() => {
    const url = new URL(window.location.href);
    const status = url.searchParams.get("gmail");
    if (!status) return;
    setFeedback(gmailFeedback.get(status) ?? "Gmail connection did not complete. Check the Google Cloud setup and try again.");
    url.searchParams.delete("gmail");
    window.history.replaceState(null, "", url);
  }, []);

  function closeEditor() { setEditor(null); consumeSeed(); }
  function changed() { closeEditor(); void refresh(); }
  async function mutate(action: string, id?: string) {
    setBusy(true);
    setFeedback("");
    try {
      const result = await request({ action, id, approved });
      setReview(null);
      if (action === "check-gmail") {
        setFeedback(result.failed
          ? "Gmail is connected. Some campaign threads could not be checked. Try again shortly."
          : "Gmail is connected. Reply check complete.");
      } else if (action === "disconnect") {
        setFeedback("Gmail disconnected from this workspace.");
      } else {
        setFeedback(action === "launch" ? "Sequence scheduled." : "Campaign updated.");
      }
      await refresh();
    } catch (error) { setFeedback(reason(error)); }
    finally { setBusy(false); }
  }

  if (!account) return <>
    {feedback && <p role="status" className="campaign-feedback">{feedback}</p>}
    <section className="panel"><EmptyState heading="Personal campaigns" detail="Sign in to save vacancies, upload résumés, and connect your Gmail mailbox." action={{ label: "Sign in", onClick: signIn }} /></section>
  </>;
  if (!data) return <section className="panel"><EmptyState heading={error || "Loading campaigns…"} action={error ? { label: "Retry", onClick: refresh } : undefined} /></section>;

  return (
    <>
      <div className="job-controls">
        <section className="panel">
          <header className="section-head"><div><h2>Gmail sending</h2><p>{data.mailbox || (data.gmailConfigured ? "Connect your personal Gmail account." : "Set up Gmail to send campaigns.")}</p></div><Mail size={18} /></header>
          <div className="alert-content">
            {data.gmailConfigured ? <>
              <p className="form-detail">Shortlist sends from your Gmail address and checks tracked campaign threads for replies.</p>
              {data.gmailPush && <p className="form-detail">Gmail reply notifications are active.</p>}
              {data.hosted && <p className="form-detail">{data.campaignSchedulerConfigured
                ? "Automatic delivery runs when the hosted scheduler checks for due campaigns."
                : "Hosted delivery needs a campaign scheduler. You can connect Gmail and check for replies here."}</p>}
              <div className="section-tools">
                <a className="button secondary compact-button" href="/api/campaigns/gmail/connect">{data.mailbox ? "Reconnect Gmail" : "Connect Gmail"}</a>
                {data.mailbox && <button className="button secondary compact-button" disabled={busy} onClick={() => mutate("check-gmail")}>Check Gmail</button>}
                {data.mailbox && <button className="text-button" disabled={busy} onClick={() => mutate("disconnect")}>Disconnect</button>}
              </div>
            </> : <>
              <p className="form-detail">Enable the Gmail API and add a Google OAuth web client to your deployment. Then connect your mailbox here.</p>
              <a className="text-button" href="https://support.google.com/cloud/answer/15544987" target="_blank" rel="noreferrer">Google OAuth setup <ArrowUpRight size={14} /></a>
            </>}
          </div>
        </section>
        <section className="panel">
          <header className="section-head"><div><h2>Résumé library</h2><p>{data.resumes.filter(item => item.filename).length} PDFs saved</p></div><FileText size={18} /></header>
          <div className="alert-content">
            <p className="form-detail">{data.aiConfigured ? "Use the master résumé to generate a role-specific hook." : "Local résumé matching is available. Connect a model provider to generate AI hooks."}</p>
            <div className="section-tools"><button className="button secondary compact-button" onClick={() => setEditor("library")}>Manage résumés and snippets</button></div>
          </div>
        </section>
      </div>

      {feedback && !review && <p role="status" className="campaign-feedback">{feedback}</p>}
      <section className="panel">
        <header className="section-head"><h2>Vacancies and sequences</h2><button className="button primary compact-button" onClick={() => setEditor("new")}><Plus size={16} /> Add vacancy</button></header>
        {data.campaigns.length ? data.campaigns.map(campaign => (
          <article className="campaign-row" key={campaign.id}>
            <div>
              <h3>{campaign.draft.role}</h3>
              <p>{[campaign.draft.company, campaign.draft.name || campaign.draft.email, campaign.draft.kind].filter(Boolean).join(" · ")}</p>
              {campaign.detail && <p>{campaign.detail}</p>}
            </div>
            <div className="campaign-status"><span className="count-pill">{campaignStatus(campaign)}</span>
              {campaign.next_at && <p>Next {scheduleTime(campaign)}</p>}
            </div>
            <div className="campaign-actions">
              {campaign.state === "draft" ? <>
                <button className="button secondary compact-button" onClick={() => setEditor(campaign)}>Edit</button>
                <button className="button secondary compact-button" onClick={() => { setApproved(false); setFeedback(""); setReview(campaign); }}>Review sequence</button>
              </> : <>
                {campaign.state === "active" && <button className="button secondary compact-button" disabled={busy} onClick={() => mutate("stop", campaign.id)}>Stop</button>}
                {["active", "done", "review"].includes(campaign.state) && <button className="text-button" disabled={busy} onClick={() => mutate("replied", campaign.id)}>Mark replied</button>}
                {campaign.state === "replied" && <button className="text-button" disabled={busy} onClick={() => mutate("interview", campaign.id)}>Mark interview</button>}
                {campaign.thread_id && data.mailbox && <a className="text-button" href={"https://mail.google.com/mail/u/" + encodeURIComponent(data.mailbox) + "/#all/" + encodeURIComponent(campaign.thread_id)} target="_blank" rel="noopener noreferrer">Gmail thread <ArrowUpRight size={14} /></a>}
              </>}
            </div>
          </article>
        )) : <EmptyState heading="No vacancies added" detail="Import a job post or start a campaign from a saved application." />}
      </section>
      {editor === "library" && <ResumeLibrary resumes={data.resumes} close={closeEditor} saved={changed} />}
      {(seed || editor === "new" || (editor && editor !== "library")) && editor !== "library" && (
        <Editor key={typeof editor === "object" ? editor?.id || seed?.id || "new" : "new"} campaign={typeof editor === "object" ? editor ?? undefined : undefined}
          seed={seed ?? undefined} seedEmail={seedEmail} contacts={contacts} data={data} close={closeEditor} saved={changed} />
      )}
      {review && <Modal title="Review sequence" description={review.draft.role + " · " + review.draft.company} close={() => setReview(null)}>
        <div className="form-body">
          <p><strong>To</strong> {review.draft.email || "Add a hiring contact first"}</p>
          <p><strong>Subject</strong> {review.draft.subject || "—"}</p>
          <p><strong>Local window</strong> 8:30–9:30 AM · {review.draft.timezone}</p>
          <p><strong>Attachment</strong> {review.draft.attachResume ? resumeFor(data.resumes, review.draft)?.filename || "Résumé PDF required" : "None"}</p>
          {[["Day 1", review.draft.opening], ["Day 4", review.draft.bump], ["Day 9", review.draft.valueAdd]].map(([label, text]) =>
            <details key={label} open={label === "Day 1"} className="campaign-message"><summary>{label}</summary><p>{text || "Add a message in the draft."}</p></details>)}
          <label className="inline-check"><input type="checkbox" checked={approved} onChange={event => setApproved(event.target.checked)} /> I’ve reviewed the recipient and all three messages</label>
          {!data.gmailConfigured || !data.mailbox ? <p className="form-detail">Connect Gmail before scheduling.</p>
            : !data.campaignSchedulerConfigured && <p className="form-detail">Configure the hosted campaign scheduler before scheduling.</p>}
          {feedback && <p role="alert" className="inline-error">{feedback}</p>}
        </div>
        <footer className="modal-footer"><div className="modal-buttons">
          <button className="button secondary" onClick={() => setReview(null)}>Back</button>
          <button className="button primary" disabled={!approved || !data.gmailConfigured || !data.mailbox || !data.campaignSchedulerConfigured || busy} onClick={() => mutate("launch", review.id)}>Schedule sequence</button>
        </div></footer>
      </Modal>}
    </>
  );
}
