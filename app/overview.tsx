import { useEffect, useState } from "react";
import {
  ArrowRight, BriefcaseBusiness, Check, ChevronRight, ClipboardList, Clock3, Database, Globe2, MapPin, Send, Trophy, Video, Wifi,
} from "lucide-react";
import type { Application, FollowUp, Stage, Workspace } from "../lib/tracker";
import { displayDate, displayTime, offsetDate, weekStart } from "../lib/tracker";

const badgeClass: Record<Stage, string> = {
  Saved: "saved", Applied: "applied", Screening: "screening", Interview: "interview",
  Offer: "offer", Accepted: "offer", Rejected: "rejected", Withdrawn: "saved",
};

const actionIcons = { Interview: Video, "Follow-up": Send, Deadline: Clock3 };

function StageBadge({ stage }: { stage: Stage }) {
  return <span className={"stage-badge " + badgeClass[stage]}><span />{stage}</span>;
}

function CompanyIcon({ company }: { company: string }) {
  const initials = company.trim().split(/\s+/).slice(0, 2).map(word => [...word][0]).join("").toUpperCase();
  return <span className="company-icon" aria-hidden="true">{initials}</span>;
}

export function ApplicationTable({ applications, open }: {
  applications: Application[];
  open: (app: Application) => void;
}) {
  return (
    <div className="table-scroll">
      <table className="application-table">
        <thead>
          <tr>
            <th scope="col">Company and role</th>
            <th scope="col">Stage</th>
            <th scope="col">Date applied</th>
            <th scope="col"><span className="sr-only">Open application</span></th>
          </tr>
        </thead>
        <tbody>
          {applications.map(app => (
            <tr key={app.id}>
              <td>
                <button className="company-cell" onClick={() => open(app)}>
                  <CompanyIcon company={app.company} />
                  <span><strong>{app.company}</strong><small>{app.role}</small></span>
                </button>
              </td>
              <td><StageBadge stage={app.stage} /></td>
              <td className="applied-date">
                {app.appliedOn ? (
                  <time dateTime={app.appliedOn} title={displayDate(app.appliedOn, { day: "numeric", month: "long", year: "numeric" })}>
                    {displayDate(app.appliedOn)}{", " + app.appliedOn.slice(0, 4)}
                  </time>
                ) : "—"}
              </td>
              <td>
                <button className="icon-button row-open" onClick={() => open(app)} aria-label={"Open " + app.company + " application"}>
                  <ChevronRight size={18} />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function EmptyState({ heading, detail, action }: {
  heading: string;
  detail?: string;
  action?: { label: string; onClick: () => void };
}) {
  return (
    <div className="empty">
      <span className="empty-icon"><ClipboardList size={22} strokeWidth={1.75} /></span>
      <h3>{heading}</h3>
      {detail && <p>{detail}</p>}
      {action && <button className="button secondary" onClick={action.onClick}>{action.label}</button>}
    </div>
  );
}

export function ActionRow({ action, application, today, toggle, open }: {
  action: FollowUp;
  application?: Application;
  today: string;
  toggle?: () => void;
  open: () => void;
}) {
  const Icon = actionIcons[action.type];
  const overdue = action.date < today && !action.completed;
  const dueToday = action.date === today && !action.completed;
  const dateLabel = displayDate(action.date, { weekday: "short", day: "numeric", month: "short" });

  return (
    <div className={"action-row" + (action.completed ? " completed" : "")}>
      <div className="action-icon"><Icon size={17} strokeWidth={1.8} /></div>
      <button className="action-detail" onClick={open}>
        <strong>{action.title}</strong>
        <span>{application?.company ? application.company + " · " : ""}{action.type}</span>
        <span className="action-date">
          {overdue && <span className="due-badge overdue">Overdue</span>}
          {dueToday && <span className="due-badge">Today</span>}
          <time dateTime={action.date + (action.time ? "T" + action.time : "")}>
            {dueToday && action.time ? displayTime(action.time) : dateLabel + (action.time ? " · " + displayTime(action.time) : "")}
          </time>
        </span>
      </button>
      {toggle && (
        <button
          type="button"
          className="complete-button"
          aria-label={action.completed ? "Reopen " + action.title : "Complete " + action.title}
          title={action.completed ? "Reopen follow-up" : "Mark complete"}
          onClick={toggle}
        >
          <Check size={16} strokeWidth={2} />
        </button>
      )}
    </div>
  );
}

const pipeline: { label: string; stages: Stage[]; color: string }[] = [
  { label: "Saved", stages: ["Saved"], color: "#a4afa8" },
  { label: "Applied", stages: ["Applied"], color: "#498268" },
  { label: "Screening", stages: ["Screening"], color: "#be9453" },
  { label: "Interview", stages: ["Interview"], color: "#8c7ab7" },
  { label: "Offer / Accepted", stages: ["Offer", "Accepted"], color: "#7b9b54" },
  { label: "Closed", stages: ["Rejected", "Withdrawn"], color: "#bc8079" },
];

function Pipeline({ applications }: { applications: Application[] }) {
  const values = pipeline.map(item => ({ ...item, count: applications.filter(app => item.stages.includes(app.stage)).length }));

  return (
    <section className="panel pipeline-panel" aria-labelledby="pipeline-heading">
      <header className="section-head"><h2 id="pipeline-heading">Application pipeline</h2></header>
      <div className="pipeline-bar" aria-hidden="true">
        {values.filter(item => item.count > 0).map(item => <span key={item.label} style={{ flex: item.count, backgroundColor: item.color }} />)}
      </div>
      <ul className="pipeline-legend">
        {values.map(item => (
          <li key={item.label}>
            <span className="pipeline-key"><i style={{ backgroundColor: item.color }} />{item.label}</span>
            <b>{item.count}</b>
          </li>
        ))}
      </ul>
    </section>
  );
}

type VacancyTotals = { vacancies: number; published_30: number; ncr_open: number; india_open: number; remote_india_open: number };

const vacancyStats = [
  { key: "vacancies", label: "Open vacancies", icon: Database },
  { key: "ncr_open", label: "Open in Delhi NCR", icon: MapPin },
  { key: "india_open", label: "Open across India", icon: Globe2 },
  { key: "remote_india_open", label: "Remote open to India", icon: Wifi },
] as const;
const number = new Intl.NumberFormat("en-IN");

export function VacancyOverview({ browse }: { browse: () => void }) {
  const [totals, setTotals] = useState<VacancyTotals | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let pending = false;
    async function refresh() {
      if (pending || document.visibilityState !== "visible") return;
      pending = true;
      try {
        const response = await fetch("/api/collection", { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("Vacancy totals unavailable");
        const data: { totals: VacancyTotals } = await response.json();
        if (!controller.signal.aborted) {
          setTotals(data.totals);
          setUnavailable(false);
        }
      } catch {
        if (!controller.signal.aborted) setUnavailable(true);
      } finally { pending = false; }
    }
    void refresh();
    window.addEventListener("focus", refresh);
    const interval = window.setInterval(refresh, 60_000);
    return () => {
      controller.abort();
      window.removeEventListener("focus", refresh);
      window.clearInterval(interval);
    };
  }, []);

  return (
    <section aria-labelledby="vacancy-overview-heading">
      <header className="section-head overview-section-heading">
        <div><h2 id="vacancy-overview-heading">Vacancy catalog</h2>
          {totals && Number.isFinite(totals.published_30) && <p>{number.format(totals.published_30)} listings published in the last 30 days</p>}
        </div>
        <button className="text-button" onClick={browse}>Browse vacancies <ArrowRight size={16} /></button>
      </header>
      {unavailable && <p className="form-detail" role="status">Could not refresh vacancy totals.</p>}
      {!unavailable && !totals && <span className="sr-only" role="status">Loading vacancy counts</span>}
      <dl className="stats-grid" aria-label="Live vacancy totals">
        {vacancyStats.map(({ key, label, icon: Icon }) => (
          <div className="panel stat-card" key={key}>
            <dt>{label}</dt><dd>{totals ? number.format(totals[key]) : "—"}</dd>
            <span className="stat-icon" aria-hidden="true"><Icon size={18} strokeWidth={1.8} /></span>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function Overview({ workspace, today, recent, pending, openApp, openAction, toggleAction, add, showApplications, showFollowUps, editGoal }: {
  workspace: Workspace;
  today: string;
  recent: Application[];
  pending: FollowUp[];
  openApp: (app: Application) => void;
  openAction: (action: FollowUp) => void;
  toggleAction?: (action: FollowUp) => void;
  add: () => void;
  showApplications: () => void;
  showFollowUps: () => void;
  editGoal: () => void;
}) {
  const { applications, profile } = workspace;
  const applied = applications.filter(app => app.appliedOn && app.appliedOn <= today);
  const monday = weekStart(today);
  const weekCount = applied.filter(app => app.appliedOn >= monday).length;
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = offsetDate(today, index - 6);
    return { date, count: applied.filter(app => app.appliedOn === date).length };
  });
  const activityCount = days.reduce((sum, day) => sum + day.count, 0);
  const chartMax = Math.max(2, ...days.map(day => day.count));
  const attentionCount = pending.filter(action => action.date <= today).length;
  const stats = [
    { label: "Applications tracked", value: applications.length, icon: BriefcaseBusiness },
    { label: "Applications sent", value: applied.length, icon: Send },
    { label: "In interview", value: applications.filter(app => app.stage === "Interview").length, icon: Video },
    { label: "Offers and acceptances", value: applications.filter(app => app.stage === "Offer" || app.stage === "Accepted").length, icon: Trophy },
  ];

  return (
    <>
      <header className="section-head overview-section-heading"><h2>Your application progress</h2></header>
      <dl className="stats-grid" aria-label="Application totals">
        {stats.map(({ label, value, icon: Icon }) => (
          <div className="panel stat-card" key={label}>
            <dt>{label}</dt><dd>{value}</dd>
            <span className="stat-icon" aria-hidden="true"><Icon size={18} strokeWidth={1.8} /></span>
          </div>
        ))}
      </dl>

      <div className="overview-work">
        <section className="panel upcoming-panel" aria-labelledby="upcoming-heading">
          <header className="section-head">
            <h2 id="upcoming-heading">Next steps</h2>
            {attentionCount > 0 && <span className="count-pill attention-count">{attentionCount} due</span>}
          </header>
          {pending.length ? (
            <div className="overview-actions">
              {pending.slice(0, 3).map(action => (
                <ActionRow key={action.id} today={today} action={action}
                  application={applications.find(app => app.id === action.applicationId)}
                  toggle={toggleAction ? () => toggleAction(action) : undefined}
                  open={() => openAction(action)} />
              ))}
            </div>
          ) : <EmptyState heading="Nothing scheduled" detail="Add an interview, deadline, or follow-up." />}
          <div className="section-footer">
            <button className="text-button" onClick={showFollowUps}>All follow-ups <ArrowRight size={16} /></button>
          </div>
        </section>

        <section className="panel recent-panel" aria-labelledby="recent-heading">
          <header className="section-head">
            <h2 id="recent-heading">Recent applications</h2>
            <button className="text-button" onClick={showApplications}>All applications <ArrowRight size={16} /></button>
          </header>
          {recent.length ? <ApplicationTable applications={recent.slice(0, 5)} open={openApp} /> : (
            <EmptyState heading="No applications yet" detail="Add a job you’ve saved or applied to." action={{ label: "Add application", onClick: add }} />
          )}
        </section>
      </div>

      <div className="overview-progress">
        <section className="panel activity-card" aria-labelledby="activity-heading">
          <header className="section-head">
            <div><h2 id="activity-heading">Application activity</h2><p>Last 7 days</p></div>
            <p className="activity-total"><strong>{activityCount}</strong> sent</p>
          </header>
          <div className="activity-chart" role="img" aria-label={days.map(day => displayDate(day.date) + ": " + day.count + " sent").join(", ")}>
            {days.map(({ date, count }) => (
              <div key={date} className={"chart-day" + (date === today ? " today" : "")}>
                <div className="chart-track">
                  <div className="chart-bar" style={{ height: count ? (count / chartMax * 100) + "%" : "3px" }} title={displayDate(date) + " · " + count + " sent"}>
                    {count > 0 && <span>{count}</span>}
                  </div>
                </div>
                <span>{displayDate(date, { weekday: "short" })}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="panel goal-card" aria-labelledby="goal-heading">
          <header className="section-head">
            <div><h2 id="goal-heading">Weekly goal</h2><p>{displayDate(monday)} – {displayDate(offsetDate(monday, 6))}</p></div>
            <button className="button secondary compact-button" aria-label="Edit weekly goal" onClick={editGoal}>Edit goal</button>
          </header>
          <div className="goal-detail">
            <p className="goal-count"><strong>{weekCount} of {profile.weeklyGoal}</strong> sent</p>
            <progress className="goal-progress" aria-label="Weekly application goal progress" value={Math.min(weekCount, profile.weeklyGoal)} max={profile.weeklyGoal} />
            <p className="goal-state">{weekCount >= profile.weeklyGoal ? "Goal reached" : (profile.weeklyGoal - weekCount) + " more to reach your goal"}</p>
          </div>
        </section>
      </div>

      <Pipeline applications={applications} />
    </>
  );
}
