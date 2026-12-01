"use client";

import { useState } from "react";
import { ArrowUpRight, Bookmark, Clipboard, Mail } from "lucide-react";
import { hiringContacts } from "../lib/hiring-contacts";
import type { Job } from "../lib/job-search";
import { emptyLead } from "../lib/outreach";
import type { LeadFields } from "../lib/outreach";
import { referralRoute } from "../lib/referral-audit";
import { referralTarget } from "../lib/referrals";
import type { ReferralTarget } from "../lib/referrals";

export function HiringContacts({ save, draft, refer }: {
  save: (job: Job) => Promise<unknown>;
  draft: (lead: LeadFields) => Promise<void>;
  refer: (target: ReferralTarget) => void;
}) {
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState("");
  return <section className="panel">
    <header className="section-head">
      <div><h2>Hiring contacts</h2><p>Public hiring posts and application contacts checked on 1 December 2026.</p></div>
    </header>
    {feedback && <p role="status" className="campaign-feedback">{feedback}</p>}
    {hiringContacts.map(contact => {
      const email = contact.email ?? "";
      const vacancyUrl = contact.vacancyUrl ?? contact.url;
      const target = { ...referralTarget(contact.company, contact.vacancy, vacancyUrl, contact.location), hook: contact.hook };
      const route = referralRoute(target);
      const subject = contact.vacancy + " application";
      const greeting = contact.name ? "Hi " + contact.name.split(" ")[0] + "," : "Hello,";
      const body = [
        greeting, contact.hook,
        "I’d be happy to share my résumé and a relevant project. Would you be open to a brief conversation?",
        "Thanks,\nAyush Gurung",
      ].join("\n\n");
      return <article className="catalog-row" key={contact.url}>
        <div>
          <h3>{contact.company} · {contact.vacancy}</h3>
          <p>{contact.location}</p>
          <p>{[contact.name, contact.role, email].filter(Boolean).join(" · ")}</p>
          {vacancyUrl !== contact.url && <p><a href={vacancyUrl} target="_blank" rel="noreferrer">Vacancy <ArrowUpRight size={13} /></a></p>}
          <p><a href={contact.url} target="_blank" rel="noreferrer">{contact.source} <ArrowUpRight size={13} /></a></p>
        </div>
        <div className="campaign-actions">
          <button className="button secondary compact-button" disabled={Boolean(busy)} onClick={async () => {
            setBusy(contact.url);
            try {
              await save({ id: vacancyUrl, board: "hiring-contact", company: contact.company, title: contact.vacancy,
                location: contact.location, locationSearch: contact.location, date: "", dateLabel: "Updated", url: vacancyUrl });
            } finally { setBusy(""); }
          }}><Bookmark size={15} /> Save vacancy</button>
          {route?.applyOnly ? <a className="button secondary compact-button" href={route.source} target="_blank" rel="noreferrer">Open careers form <ArrowUpRight size={14} /></a>
            : <button className="button secondary compact-button" onClick={() => refer(target)}>Prepare referral</button>}
          {!route?.applyOnly && (email ? <button className="button secondary compact-button" disabled={Boolean(busy)} onClick={async () => {
            setBusy(contact.url);
            try {
              await draft({ ...emptyLead("Job outreach"), name: contact.name, role: contact.role, company: contact.company,
                email, source: contact.url, notes: contact.vacancy + " · " + contact.location, subject, message: body });
            } finally { setBusy(""); }
          }}><Mail size={15} /> Save lead and draft</button>
            : <button className="button secondary compact-button" onClick={async () => {
              try {
                await navigator.clipboard.writeText(body);
                setFeedback("Introduction copied for " + contact.company + ".");
              } catch { setFeedback("Could not copy the introduction."); }
            }}><Clipboard size={15} /> Copy introduction</button>)}
        </div>
      </article>;
    })}
  </section>;
}
