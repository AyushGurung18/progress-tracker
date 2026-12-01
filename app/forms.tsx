"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { ArrowUpRight, CalendarPlus, Trash2, X } from "lucide-react";
import {
  actionTypes, displayDate, displayTime, requiresAppliedDate, safeUrl, stages,
} from "../lib/tracker";
import type { Application, FollowUp, Stage } from "../lib/tracker";

export type SaveApplication = Omit<Application, "id" | "updatedAt">;
export type SaveFollowUp = Omit<FollowUp, "id" | "completed">;

export function Modal({ title, description, children, close }: {
  title: string;
  description?: string;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className="modal"
      aria-labelledby="modal-title"
      aria-describedby={description ? "modal-description" : undefined}
      onCancel={event => {
        event.preventDefault();
        close();
      }}
      onClick={event => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div className="modal-inner">
        <header className="modal-head">
          <div>
            <h2 id="modal-title">{title}</h2>
            {description && <p id="modal-description">{description}</p>}
          </div>
          <button className="icon-button" type="button" aria-label="Close dialog" onClick={close}><X size={18} /></button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

function RemoveButton({ label, remove }: { label: string; remove: () => void }) {
  const [confirm, setConfirm] = useState(false);

  if (confirm) {
    return (
      <div className="delete-confirm">
        <span>{label}</span>
        <button type="button" className="text-button danger" onClick={remove}>Delete</button>
        <button type="button" className="text-button" onClick={() => setConfirm(false)}>Keep</button>
      </div>
    );
  }

  return (
    <button type="button" className="icon-button danger" aria-label={label} onClick={() => setConfirm(true)}>
      <Trash2 size={17} />
    </button>
  );
}

export function ApplicationForm({ application, today, targetRole, close, save, remove, schedule, campaign, referral }: {
  application?: Application;
  today: string;
  targetRole: string;
  close: () => void;
  save: (values: SaveApplication) => Promise<boolean>;
  remove?: () => void;
  schedule?: () => void;
  campaign?: () => void;
  referral?: () => void;
}) {
  const [stage, setStage] = useState<Stage>(application?.stage ?? "Applied");
  const [appliedOn, setAppliedOn] = useState(application?.appliedOn ?? today);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    const fields = new FormData(event.currentTarget);
    const company = String(fields.get("company")).trim();
    const role = String(fields.get("role")).trim();
    const rawUrl = String(fields.get("url")).trim();
    const url = rawUrl ? safeUrl(rawUrl) : "";

    if (!company || !role) {
      setError("Enter a company and job title.");
      return;
    } else if (rawUrl && (!url || url.length > 2048)) {
      setError("Enter a valid HTTP or HTTPS job posting link.");
      return;
    }
    setBusy(true);
    const saved = await save({
      company, role, stage, appliedOn, url,
      location: String(fields.get("location")).trim(),
      notes: String(fields.get("notes")).trim(),
    });
    setBusy(false);
    if (saved) close();
    else {
      setError("The application could not be saved. Try again.");
    }
  }

  return (
    <Modal title={application ? "Edit application" : "New application"} close={close}>
      <form onSubmit={submit}>
        <div className="form-body">
          <div className="form-grid">
            <label>Company<input name="company" autoFocus required maxLength={120} defaultValue={application?.company} placeholder="Company name" /></label>
            <label>Job title<input name="role" required maxLength={120} defaultValue={application?.role} placeholder={targetRole || "Job title"} /></label>
            <label>
              Stage
              <select value={stage} onChange={event => {
                const nextStage = event.target.value as Stage;
                setStage(nextStage);
                if (requiresAppliedDate(nextStage) && !appliedOn) setAppliedOn(today);
                if (nextStage === "Saved" && !application?.appliedOn) setAppliedOn("");
              }}>
                {stages.map(option => <option key={option}>{option}</option>)}
              </select>
            </label>
            <label>
              Date applied
              <input type="date" value={appliedOn} onChange={event => setAppliedOn(event.target.value)} required={requiresAppliedDate(stage)} max={today} />
            </label>
          </div>
          <label>Location<input name="location" maxLength={120} defaultValue={application?.location} placeholder="Remote, hybrid, or city" /></label>
          <label>Job posting<input name="url" type="url" maxLength={2048} defaultValue={application?.url} placeholder="https://" /></label>
          <label>Notes<textarea name="notes" maxLength={6000} defaultValue={application?.notes} placeholder="Recruiter, next steps, or interview prep" rows={4} /></label>
          {application?.url && (
            <a className="text-button" href={safeUrl(application.url)} target="_blank" rel="noopener noreferrer">
              Open job posting <ArrowUpRight size={15} />
            </a>
          )}
          {referral && <button type="button" className="text-button" onClick={referral}>Prepare referral</button>}
          {campaign && <button type="button" className="text-button" onClick={campaign}>Prepare outreach campaign</button>}
          {schedule && <button type="button" className="text-button" onClick={schedule}><CalendarPlus size={17} /> Schedule a follow-up</button>}
          {error && <p className="inline-error" role="alert">{error}</p>}
        </div>
        <footer className="modal-footer">
          {remove && <RemoveButton label="Delete application and follow-ups?" remove={remove} />}
          <div className="modal-buttons">
            <button type="button" className="button secondary" onClick={close}>Cancel</button>
            <button className="button primary" type="submit" disabled={busy}>{application ? "Save changes" : "Add application"}</button>
          </div>
        </footer>
      </form>
    </Modal>
  );
}

export function FollowUpForm({ action, applications, applicationId, today, close, save, remove }: {
  action?: FollowUp;
  applications: Application[];
  applicationId?: string;
  today: string;
  close: () => void;
  save: (values: SaveFollowUp) => Promise<boolean>;
  remove?: () => void;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    const fields = new FormData(event.currentTarget);
    const title = String(fields.get("title")).trim();

    if (!title) {
      setError("Enter a title for this follow-up.");
      return;
    }
    setBusy(true);
    const saved = await save({
      title,
      applicationId: String(fields.get("application")),
      type: String(fields.get("type")) as FollowUp["type"],
      date: String(fields.get("date")),
      time: String(fields.get("time")),
    });
    setBusy(false);
    if (saved) close();
    else {
      setError("This follow-up couldn’t be saved. Check that the application is still in your tracker and try again.");
    }
  }

  return (
    <Modal title={action ? "Edit follow-up" : "New follow-up"} close={close}>
      <form onSubmit={submit}>
        <div className="form-body">
          <label>Application
            <select name="application" required defaultValue={action?.applicationId ?? applicationId ?? ""}>
              <option value="" disabled>Choose an application</option>
              {applications.map(app => <option key={app.id} value={app.id}>{app.company} · {app.role}</option>)}
            </select>
          </label>
          <div className="form-grid">
            <label>Type<select name="type" defaultValue={action?.type}>{actionTypes.map(type => <option key={type}>{type}</option>)}</select></label>
            <label>Title<input autoFocus name="title" required maxLength={160} defaultValue={action?.title} placeholder="e.g. Technical interview" /></label>
            <label>Date<input type="date" name="date" required defaultValue={action?.date ?? today} /></label>
            <label>Time <span className="optional">(optional)</span><input type="time" name="time" defaultValue={action?.time} /></label>
          </div>
          {error && <p className="inline-error" role="alert">{error}</p>}
        </div>
        <footer className="modal-footer">
          {remove && <RemoveButton label="Delete follow-up?" remove={remove} />}
          <div className="modal-buttons">
            <button type="button" className="button secondary" onClick={close}>Cancel</button>
            <button type="submit" className="button primary" disabled={busy}>{action ? "Save changes" : "Add follow-up"}</button>
          </div>
        </footer>
      </form>
    </Modal>
  );
}

export function ExampleDetails({ application, action, close }: {
  application?: Application;
  action?: FollowUp;
  close: () => void;
}) {
  return (
    <Modal
      title={action?.title ?? application?.role ?? "Example application"}
      description={application?.company}
      close={close}
    >
      <div className="form-body example-details">
        <span className="demo-pill">Example data</span>
        {action ? (
          <dl>
            <div><dt>Type</dt><dd>{action.type}</dd></div>
            <div><dt>Date</dt><dd>{displayDate(action.date)}{action.time && " · " + displayTime(action.time)}</dd></div>
          </dl>
        ) : application && (
          <dl>
            <div><dt>Stage</dt><dd>{application.stage}</dd></div>
            <div><dt>Location</dt><dd>{application.location}</dd></div>
            <div><dt>Date applied</dt><dd>{application.appliedOn ? displayDate(application.appliedOn) : "—"}</dd></div>
            {application.notes && <div><dt>Notes</dt><dd>{application.notes}</dd></div>}
          </dl>
        )}
      </div>
      <footer className="modal-footer">
        <div className="modal-buttons">
          <button type="button" className="button secondary" onClick={close}>Close</button>
        </div>
      </footer>
    </Modal>
  );
}
