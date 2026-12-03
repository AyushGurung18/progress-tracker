"use client";

import { useState } from "react";
import { ArrowUpRight, Clipboard, Users } from "lucide-react";
import { auditedReferrals, referralRoute } from "../lib/referral-audit";
import { referralMessage, referralSearch, referralStages } from "../lib/referrals";
import type { Referral, ReferralStage, ReferralTarget } from "../lib/referrals";
import { safeUrl } from "../lib/tracker";
import { Modal } from "./forms";
import { EmptyState } from "./overview";

export function Referrals({ saved, open, prepare }: {
  saved: Referral[]; open: (target: ReferralTarget) => void; prepare: () => Promise<boolean>;
}) {
  const [filter, setFilter] = useState("all");
  const [preparing, setPreparing] = useState(false);
  const [notice, setNotice] = useState("");
  const byId = new Map(saved.map(referral => [referral.id, referral]));
  const targets = [...new Map([...auditedReferrals, ...saved].map(target => [target.id, target])).values()];
  const show = targets.filter(target => filter === "all" || byId.get(target.id)?.stage === filter);
  return <section className="panel">
    <header className="section-head">
      <div><h2>Referrals</h2><p>{auditedReferrals.length} hiring routes reviewed through 3 December 2026. Track the introductions and requests you prepare.</p></div>
    </header>
    <div className="table-toolbar">
      <select className="stage-filter" value={filter} aria-label="Referral stage filter" onChange={event => setFilter(event.target.value)}>
        <option value="all">All referral leads</option>
        {referralStages.map(stage => <option key={stage}>{stage}</option>)}
      </select>
      <span className="count-pill">{saved.length} tracked</span>
      <button className="button secondary compact-button" disabled={preparing} onClick={async () => {
        setPreparing(true);
        try { setNotice(await prepare() ? "Reviewed drafts are ready." : "Could not save the reviewed drafts."); }
        finally { setPreparing(false); }
      }}>Save reviewed drafts</button>
    </div>
    {notice && <p role="status" className="campaign-feedback">{notice}</p>}
    {!show.length && <EmptyState heading="No referrals in this stage" />}
    {show.map(target => {
      const draft = byId.get(target.id);
      const route = referralRoute(target);
      return <article key={target.id} className="catalog-row">
        <div>
          <h3>{target.company}{target.role ? " · " + target.role : ""}</h3>
          {target.location && <p>{target.location}</p>}
          {route && <p><a href={route.source} target="_blank" rel="noreferrer">{[route.name, route.title].filter(Boolean).join(" · ") || route.label} <ArrowUpRight size={13} /></a></p>}
          {route?.note && <p>{route.note}</p>}
        </div>
        <div className="campaign-actions">
          <span className="stage-badge saved">{draft?.stage ?? (route?.applyOnly ? "Careers form only" : "Ready to prepare")}</span>
          {route?.applyOnly
            ? <a className="button secondary compact-button" href={route.source} target="_blank" rel="noreferrer">Open careers form <ArrowUpRight size={14} /></a>
            : <button className="button secondary compact-button" onClick={() => open(target)}><Users size={15} />{draft ? "Open referral" : "Prepare referral"}</button>}
        </div>
      </article>;
    })}
  </section>;
}

export function ReferralEditor({ target, draft, candidate, sender, close, save }: {
  target: ReferralTarget; draft?: Referral; candidate?: { name: string; source: string };
  sender: string; close: () => void; save: (draft: Referral) => Promise<boolean>;
}) {
  const route = referralRoute(target);
  const introduction = route?.label === "Hiring contact" || route?.label === "Leadership contact" || route?.label === "Team page";
  const [name, setName] = useState(draft?.name ?? route?.name ?? candidate?.name ?? "");
  const [source, setSource] = useState(draft?.source ?? route?.profile ?? route?.source ?? safeUrl(candidate?.source ?? ""));
  const [stage, setStage] = useState<ReferralStage>(draft?.stage ?? "Draft");
  const [message, setMessage] = useState(() => draft?.message ?? referralMessage(target, name, sender, introduction));
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);

  return <Modal title="Prepare referral" description={[target.company, target.role, target.location].filter(Boolean).join(" · ")} close={close}>
    {route?.applyOnly ? <div className="form-body">
      <p>{route.note}</p>
      <a className="text-button" href={route.source} target="_blank" rel="noreferrer">Open careers form <ArrowUpRight size={14} /></a>
    </div> : <form onSubmit={async event => {
      event.preventDefault();
      const profile = source.trim();
      if (profile && !safeUrl(profile)) { setFeedback("Enter a valid contact or source link."); return; }
      setBusy(true);
      try {
        const saved = await save({ ...target, name: name.trim(), source: profile, stage, message: message.trim(), updatedAt: new Date().toISOString() });
        setFeedback(saved ? "Referral saved." : "Could not save the referral.");
      } finally { setBusy(false); }
    }}>
      <div className="form-body">
        {route?.note && <p className="form-detail">{route.note}</p>}
        <div className="campaign-actions">
          {target.url && <a className="text-button" href={target.url} target="_blank" rel="noreferrer">Open vacancy <ArrowUpRight size={14} /></a>}
          {route && <a className="text-button" href={route.source} target="_blank" rel="noreferrer">Contact evidence <ArrowUpRight size={14} /></a>}
          <a className="text-button" href={referralSearch(target.company, true)} target="_blank" rel="noreferrer">Find employees <ArrowUpRight size={14} /></a>
          <a className="text-button" href={referralSearch(target.company, false)} target="_blank" rel="noreferrer">Find referral posts <ArrowUpRight size={14} /></a>
        </div>
        <div className="form-grid">
          <label>Contact name<input value={name} maxLength={120} onChange={event => setName(event.target.value)} /></label>
          <label>Referral stage<select value={stage} onChange={event => setStage(event.target.value as ReferralStage)}>
            {referralStages.map(option => <option key={option}>{option}</option>)}
          </select></label>
        </div>
        <label>Contact or source link<input type="url" value={source} maxLength={2048} onChange={event => setSource(event.target.value)} /></label>
        <label>Introduction<textarea rows={8} value={message} maxLength={6000} onChange={event => setMessage(event.target.value)} required /></label>
        {feedback && <p role="status">{feedback}</p>}
      </div>
      <footer className="modal-footer">
        <button type="button" className="button secondary" onClick={async () => {
          try { await navigator.clipboard.writeText(message); setFeedback("Introduction copied."); }
          catch { setFeedback("Could not copy the introduction."); }
        }}><Clipboard size={15} /> Copy introduction</button>
        <div className="modal-buttons"><button type="submit" className="button primary" disabled={busy || !message.trim()}>Save referral</button></div>
      </footer>
    </form>}
  </Modal>;
}
