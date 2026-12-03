"use client";

import { useState } from "react";
import { ArrowUpRight, Bookmark, Clipboard, Mail } from "lucide-react";
import { communityHiringSources, hiringContacts, recentHiringContacts } from "../lib/hiring-contacts";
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
  return <>
    <section className="panel">
      <header className="section-head">
        <div><h2>Hiring contacts</h2><p>Latest public hiring leads checked on 3 December 2026.</p></div>
      </header>
      {feedback && <p role="status" className="campaign-feedback">{feedback}</p>}
      {[...recentHiringContacts, ...hiringContacts].map(contact => {
        const email = contact.email ?? "";
        const vacancyUrl = contact.vacancyUrl ?? contact.url;
        const target = { ...referralTarget(contact.company, contact.vacancy, vacancyUrl, contact.location), hook: contact.hook };
        const route = referralRoute(target);
        const applicationUrl = route?.applyOnly ? route.applyUrl ?? route.source : contact.applyOnly ? vacancyUrl : "";
        const subject = contact.subject ?? contact.vacancy + " application";
        const greeting = contact.name && !email ? "Hi " + contact.name.split(" ")[0] + "," : "Hello,";
        const body = [
          greeting, contact.hook,
          "I’d be happy to share my résumé and a relevant project. Would you be open to a brief conversation?",
          "Thanks,\nAyush Gurung",
        ].join("\n\n");
        return <article className="catalog-row" key={vacancyUrl}>
          <div>
            <h3>{contact.company} · {contact.vacancy}</h3>
            <p>{contact.location}</p>
            <p>{[route?.name ?? contact.name, route?.title ?? contact.role, email].filter(Boolean).join(" · ")}</p>
            {contact.note && <p>{contact.note}</p>}
            {route?.profile && route.profile !== contact.url && <p><a href={route.profile} target="_blank" rel="noreferrer">LinkedIn profile <ArrowUpRight size={13} /></a></p>}
            {vacancyUrl !== contact.url && !applicationUrl && <p><a href={vacancyUrl} target="_blank" rel="noreferrer">Vacancy <ArrowUpRight size={13} /></a></p>}
            <p>{applicationUrl === contact.url ? contact.source
              : <a href={contact.url} target="_blank" rel="noreferrer">{contact.source} <ArrowUpRight size={13} /></a>}</p>
          </div>
          <div className="campaign-actions">
            <button className="button secondary compact-button" disabled={Boolean(busy)} onClick={async () => {
              setBusy(contact.url);
              try {
                await save({ id: vacancyUrl, board: "hiring-contact", company: contact.company, title: contact.vacancy,
                  location: contact.location, locationSearch: contact.location, date: "", dateLabel: "Updated", url: vacancyUrl });
              } finally { setBusy(""); }
            }}><Bookmark size={15} /> Save vacancy</button>
            {applicationUrl ? <a className="button secondary compact-button" href={applicationUrl} target="_blank" rel="noreferrer">Open application <ArrowUpRight size={14} /></a>
              : <button className="button secondary compact-button" onClick={() => refer(target)}>Prepare referral</button>}
            {!applicationUrl && (email ? <button className="button secondary compact-button" disabled={Boolean(busy)} onClick={async () => {
              setBusy(contact.url);
              try {
                await draft({ ...emptyLead("Job outreach"), name: contact.name, role: contact.role, company: contact.company,
                  email, source: contact.url, notes: [contact.vacancy, contact.location, contact.note].filter(Boolean).join(" · "), subject, message: body });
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
    </section>
    <section className="panel">
      <header className="section-head"><div><h2>Reddit leads to check</h2><p>Community threads and leads awaiting employer or eligibility confirmation.</p></div></header>
      {communityHiringSources.map(source => <article className="catalog-row" key={source.url}>
        <div>
          <h3><a href={source.url} target="_blank" rel="noreferrer">{source.title} <ArrowUpRight size={14} /></a></h3>
          <p>{source.note}</p>
        </div>
      </article>)}
    </section>
  </>;
}
