import { randomUUID } from "node:crypto";
import type { PushSubscription } from "web-push";
import { database } from "./database";
import type { JobFilters } from "./job-search";

export const hosted = process.env.VERCEL === "1";
export const alertsConfigured = Boolean(process.env.DATABASE_URL && process.env.NEON_AUTH_BASE_URL &&
  process.env.NEON_AUTH_COOKIE_SECRET && (!hosted || process.env.CRON_SECRET));

export type Watch = {
  subscription: PushSubscription;
  filters: JobFilters;
  seen: string[];
  boards: string[];
  checkedAt: string;
  lastAlertAt: string;
};
export type AlertState = { watches: Record<string, Watch>; vapid?: { publicKey: string; privateKey: string } };

export async function readAlertState(): Promise<AlertState> {
  const sql = database();
  const [row] = await sql`SELECT data FROM shortlist.job_alert_state WHERE id = 1`;
  if (!row) throw new Error("Apply the Shortlist database migration.");
  return row.data as AlertState;
}

export async function withAlertState<T>(callback: (state: AlertState) => Promise<[T, boolean]> | [T, boolean]): Promise<T> {
  const sql = database();
  const lock = randomUUID();
  const [row] = await sql`UPDATE shortlist.job_alert_state
    SET lease_id = ${lock}::uuid, lease_until = now() + interval '60 seconds'
    WHERE id = 1 AND (lease_until IS NULL OR lease_until < now()) RETURNING data`;
  if (!row) throw new Error("Alert storage is busy.");

  try {
    const state = row.data as AlertState;
    const [result, changed] = await callback(state);
    if (changed) {
      const [saved] = await sql`UPDATE shortlist.job_alert_state SET data = ${JSON.stringify(state)}::jsonb
        WHERE id = 1 AND lease_id = ${lock}::uuid RETURNING id`;
      if (!saved) throw new Error("Alert storage lease expired.");
    }
    return result;
  } finally {
    await sql`UPDATE shortlist.job_alert_state SET lease_id = NULL, lease_until = NULL
      WHERE id = 1 AND lease_id = ${lock}::uuid`.catch(() => {});
  }
}
