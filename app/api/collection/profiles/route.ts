import { database } from "../../../../lib/database";
import { signedInUser } from "../../../../lib/neon-auth";
import { employerKey, parseProfile, profilesPerUpload } from "../../../../lib/referral-profiles";
import type { ReferralProfile } from "../../../../lib/referral-profiles";

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET(request: Request) {
  try {
    const user = await signedInUser();
    if (!user) return json({ error: "Sign in to access your profiles." }, 401);

    const company = employerKey((new URL(request.url).searchParams.get("company") ?? "").slice(0, 240));
    const sql = database();
    if (company) {
      const rows = await sql`SELECT profile_url, name, title, company, location
        FROM shortlist.referral_profiles WHERE user_id = ${user.id} AND company_key = ${company}
        ORDER BY name, profile_url LIMIT 101`;
      return json({ profiles: rows.slice(0, 100), more: rows.length > 100 });
    }

    const [stats] = await sql`SELECT count(*)::int AS profiles, count(DISTINCT company_key)::int AS employers
      FROM shortlist.referral_profiles WHERE user_id = ${user.id}`;
    return json(stats);
  } catch {
    return json({ error: "Could not load your profiles." }, 503);
  }
}

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return json({ error: "Invalid origin." }, 403);
  try {
    const user = await signedInUser();
    if (!user) return json({ error: "Sign in to import your profiles." }, 401);
    const raw = await request.text();
    if (Buffer.byteLength(raw) > 1_500_000) return json({ error: "Profile upload is too large." }, 413);
    let rows: unknown;
    try { rows = JSON.parse(raw); } catch { return json({ error: "Invalid profile data." }, 400); }
    if (!Array.isArray(rows) || !rows.length || rows.length > profilesPerUpload) {
      return json({ error: "Upload 1 to 1,000 profiles per batch." }, 400);
    }
    const profiles = new Map<string, ReferralProfile & { company_key: string }>();
    for (const row of rows) {
      const profile = parseProfile(row);
      if (profile) profiles.set(profile.profile_url, { ...profile, company_key: employerKey(profile.company) });
    }
    if (!profiles.size) return json({ error: "No rows had a name, title, employer, and LinkedIn profile URL." }, 400);
    const sql = database();
    await sql`INSERT INTO shortlist.referral_profiles (user_id, profile_url, name, title, company, company_key, location)
      SELECT ${user.id}, profile_url, name, title, company, company_key, location
      FROM jsonb_to_recordset(${JSON.stringify([...profiles.values()])}::jsonb)
        AS person(profile_url text, name text, title text, company text, company_key text, location text)
      ON CONFLICT (user_id, profile_url) DO UPDATE SET
        name = EXCLUDED.name, title = EXCLUDED.title, company = EXCLUDED.company, company_key = EXCLUDED.company_key,
        location = EXCLUDED.location`;
    return json({ saved: profiles.size, skipped: rows.length - profiles.size });
  } catch {
    return json({ error: "Could not save this profile batch." }, 503);
  }
}
