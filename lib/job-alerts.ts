import { createHash, timingSafeEqual } from "node:crypto";
import { generateVAPIDKeys, sendNotification } from "web-push";
import type { PushSubscription } from "web-push";
import { getJobFeed } from "./job-boards";
import { matchesJob, refreshMs } from "./job-search";
import type { Feed, JobFilters } from "./job-search";
import { alertsConfigured, hosted, readAlertState, withAlertState } from "./job-alert-store";
import type { AlertState, Watch } from "./job-alert-store";

function vapid(state: AlertState) {
  const { SHORTLIST_VAPID_PUBLIC_KEY: publicKey, SHORTLIST_VAPID_PRIVATE_KEY: privateKey,
    SHORTLIST_VAPID_SUBJECT: subject } = process.env;
  if (publicKey && privateKey && subject) return { publicKey, privateKey, subject };
  if (!state.vapid) throw new Error("Missing push keys");
  return { ...state.vapid, subject: "https://github.com/AyushGurung18/progress-tracker" };
}

export function alertPublicKey() {
  return withAlertState(state => {
    const hasKeys = Boolean(state.vapid);
    state.vapid ??= generateVAPIDKeys();
    return [vapid(state).publicKey, !hasKeys];
  });
}

export function matchesSecret(provided: string, expected: string) {
  if (!provided || !expected) return false;
  const left = createHash("sha256").update(provided).digest();
  const right = createHash("sha256").update(expected).digest();
  return timingSafeEqual(left, right);
}

export function deviceId(value: string | null, owner: string) {
  if (!owner || !value || !/^[0-9a-f-]{36}$/i.test(value)) return "";
  return createHash("sha256").update(owner + ":" + value).digest("hex");
}

export function validSubscription(value: unknown): value is PushSubscription {
  if (!value || typeof value !== "object") return false;
  const { endpoint, keys } = value as Partial<PushSubscription>;
  if (typeof endpoint !== "string" || endpoint.length > 2048 || !keys ||
    typeof keys.auth !== "string" || !/^[A-Za-z0-9_-]{22}$/.test(keys.auth) ||
    typeof keys.p256dh !== "string" || !/^[A-Za-z0-9_-]{87}$/.test(keys.p256dh)) return false;

  try {
    const url = new URL(endpoint);
    const host = url.hostname;
    const supported = host === "fcm.googleapis.com" || host === "updates.push.services.mozilla.com" ||
      host === "web.push.apple.com" || host.endsWith(".push.apple.com") || host.endsWith(".notify.windows.com");
    return supported && url.protocol === "https:" && !url.port && !url.username && !url.password && !url.hash;
  } catch {
    return false;
  }
}

function baseline(feed: Feed, subscription: PushSubscription, filters: JobFilters): Watch {
  return {
    subscription, filters,
    seen: feed.jobs.map(job => job.id),
    boards: feed.boards.filter(board => board.available).map(board => board.id),
    checkedAt: feed.checkedAt,
    lastAlertAt: "",
  };
}

export async function addWatch(id: string, subscription: PushSubscription, filters: JobFilters) {
  const feed = await getJobFeed();
  return withAlertState<boolean>(state => {
    if (!state.watches[id] && Object.keys(state.watches).length >= 10) return [false, false];
    const previous = state.watches[id];
    state.watches[id] = previous ? { ...previous, subscription, filters } : baseline(feed, subscription, filters);
    return [true, true];
  });
}

async function deliver(state: AlertState, watch: Watch, title: string, body: string) {
  try {
    await sendNotification(watch.subscription, JSON.stringify({ title, body }), {
      vapidDetails: vapid(state), timeout: 5000, TTL: 1800, urgency: "high",
    });
    return "sent";
  } catch (error) {
    const status = (error as { statusCode?: number }).statusCode;
    return status === 404 || status === 410 ? "expired" : "failed";
  }
}

export async function testWatch(id: string) {
  return withAlertState(state => {
    const watch = state.watches[id];
    if (!watch) return ["missing", false];
    return deliver(state, watch, "Shortlist test alert", "New job matches will appear here.").then(result => {
      if (result === "expired") delete state.watches[id];
      return [result, result === "expired"];
    });
  });
}

export async function checkAlerts() {
  if (!alertsConfigured || !Object.keys((await readAlertState()).watches).length) return { notified: 0 };
  const feed = await getJobFeed();
  if (!feed.boards.some(board => board.available)) return { notified: 0, unavailable: true };

  return withAlertState(async state => {
    const currentBoards = feed.boards.filter(board => board.available).map(board => board.id);
    const currentJobs = feed.jobs.map(job => job.id);
    const results = await Promise.all(Object.entries(state.watches).map(async ([id, watch]) => {
      const seen = new Set(watch.seen);
      const knownBoards = new Set(watch.boards);
      const fresh = feed.jobs.filter(job => knownBoards.has(job.board) && !seen.has(job.id) && matchesJob(job, watch.filters));
      if (fresh.length) {
        const title = fresh.length === 1 ? "New job match" : fresh.length + " new job matches";
        const body = fresh.slice(0, 2).map(job => job.title + " · " + job.company).join("\n");
        const result = await deliver(state, watch, title, body);
        if (result === "expired") {
          delete state.watches[id];
          return 0;
        }
        if (result === "failed") return 0;
        watch.lastAlertAt = new Date().toISOString();
      }

      watch.checkedAt = feed.checkedAt;
      watch.boards = [...new Set([...watch.boards, ...currentBoards])];
      watch.seen = [...new Set([...currentJobs, ...watch.seen])].slice(0, Math.max(10000, currentJobs.length));
      return fresh.length ? 1 : 0;
    }));
    return [{ notified: results.reduce<number>((sum, item) => sum + item, 0) }, true];
  });
}

const runtime = globalThis as typeof globalThis & { shortlistAlertTimer?: ReturnType<typeof setInterval> };

export function startLocalAlerts() {
  if (!alertsConfigured || hosted || runtime.shortlistAlertTimer) return;
  runtime.shortlistAlertTimer = setInterval(() => {
    void checkAlerts().catch(() => console.error("Shortlist could not check job alerts."));
  }, refreshMs);
  runtime.shortlistAlertTimer.unref();
}
