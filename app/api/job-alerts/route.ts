import { addWatch, alertPublicKey, deviceId, testWatch, validSubscription } from "../../../lib/job-alerts";
import { alertsConfigured, readAlertState, withAlertState } from "../../../lib/job-alert-store";
import { parseJobFilters } from "../../../lib/job-search";
import { signedInUser } from "../../../lib/neon-auth";

function json(value: unknown, status = 200) {
  return Response.json(value, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET(request: Request) {
  if (!alertsConfigured) return json({ configured: false, signedIn: false, enabled: false });
  try {
    const user = await signedInUser();
    const device = deviceId(request.headers.get("x-shortlist-device"), user?.id ?? "");
    const watch = user && device ? (await readAlertState()).watches[device] : undefined;
    return json({
      configured: true, signedIn: Boolean(user), enabled: Boolean(watch),
      checkedAt: watch?.checkedAt ?? "", lastAlertAt: watch?.lastAlertAt ?? "", filters: watch?.filters,
    });
  } catch {
    return json({ error: "Could not load alert status." }, 503);
  }
}

export async function POST(request: Request) {
  if (!alertsConfigured) return json({ error: "Background alerts are unavailable." }, 503);
  if (request.headers.get("origin") !== new URL(request.url).origin) return json({ error: "Invalid origin." }, 403);

  try {
    const user = await signedInUser();
    if (!user) return json({ error: "Sign in to enable browser alerts." }, 401);
    const id = deviceId(request.headers.get("x-shortlist-device"), user.id);
    if (!id) return json({ error: "Invalid device request." }, 400);

    const text = await request.text();
    if (text.length > 8000) return json({ error: "Invalid device request." }, 400);
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      return json({ error: "Invalid device request." }, 400);
    }
    if (!body || typeof body !== "object") return json({ error: "Invalid device request." }, 400);

    if (body.action === "key") return json({ publicKey: await alertPublicKey() });
    if (body.action === "enable") {
      const filters = parseJobFilters(body.filters);
      if (!filters || !validSubscription(body.subscription)) return json({ error: "Unsupported browser push subscription." }, 400);
      return await addWatch(id, body.subscription, filters)
        ? json({ enabled: true })
        : json({ error: "The tracker has reached its device limit." }, 409);
    }
    if (body.action === "disable") {
      await withAlertState(state => {
        const exists = Boolean(state.watches[id]);
        delete state.watches[id];
        return [null, exists];
      });
      return json({ enabled: false });
    }
    if (body.action === "test") {
      const result = await testWatch(id);
      return result === "sent"
        ? json({ sent: true })
        : json({ error: result === "missing" || result === "expired" ? "Enable alerts on this browser again." : "The browser push service did not accept the alert." }, 502);
    }
    return json({ error: "Unknown alert action." }, 400);
  } catch {
    return json({ error: "Could not update alerts. Try again in a moment." }, 503);
  }
}
