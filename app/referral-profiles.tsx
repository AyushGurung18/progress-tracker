"use client";

import { useEffect, useState } from "react";
import { parseProfileCsv, profilesPerUpload } from "../lib/referral-profiles";
import type { ReferralProfile } from "../lib/referral-profiles";

type Stats = { profiles: number; employers: number };
const endpoint = "/api/collection/profiles";
type CompanyProfiles = { profiles: ReferralProfile[]; more: boolean };

async function read<T>(resource = endpoint, options?: RequestInit): Promise<T> {
  const response = await fetch(resource, { cache: "no-store", ...options });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Could not access referral profiles.");
  return data;
}

export function ReferralProfileImport() {
  const [stats, setStats] = useState<Stats>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const request = new AbortController();
    read<Stats>(endpoint, { signal: request.signal }).then(setStats).catch(error => {
      if (!request.signal.aborted) setMessage(error.message);
    });
    return () => request.abort();
  }, []);

  return <div className="table-toolbar">
    <label>Import professional profiles (CSV)
      <input type="file" accept=".csv,text/csv" disabled={busy} onChange={async event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = "";
        if (!file) return;
        setBusy(true);
        let saved = 0;
        try {
          const { profiles, skipped } = parseProfileCsv(await file.text());
          if (!profiles.length) {
            setMessage("The CSV needs name, title, company, and LinkedIn profile URL columns.");
            return;
          }
          for (let index = 0; index < profiles.length; index += profilesPerUpload) {
            const batch = profiles.slice(index, index + profilesPerUpload);
            const data = await read<{ saved: number }>(endpoint, {
              method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(batch),
            });
            saved += data.saved;
            setMessage("Processed " + saved.toLocaleString("en-IN") + " of " + profiles.length.toLocaleString("en-IN") + " profiles.");
          }
          setStats(await read<Stats>());
          setMessage("Processed " + saved.toLocaleString("en-IN") + " profiles. " + skipped.toLocaleString("en-IN") + " invalid or duplicate rows skipped.");
        } catch (error) {
          setMessage((saved ? "Saved " + saved.toLocaleString("en-IN") + " profiles before the import stopped. " : "")
            + (error instanceof Error ? error.message : "Could not import the CSV."));
          if (saved) read<Stats>().then(setStats).catch(() => {});
        } finally {
          setBusy(false);
        }
      }} />
    </label>
    {stats && <p>{stats.profiles.toLocaleString("en-IN")} imported profiles across {stats.employers.toLocaleString("en-IN")} employers.</p>}
    {message && <p role="status">{message}</p>}
  </div>;
}

export function ReferralProfilePicker({ company, current, choose }: {
  company: string; current: string; choose: (profile: ReferralProfile) => void;
}) {
  const [result, setResult] = useState<CompanyProfiles>();
  const [error, setError] = useState("");

  useEffect(() => {
    const request = new AbortController();
    const resource = endpoint + "?" + new URLSearchParams({ company });
    read<CompanyProfiles>(resource, { signal: request.signal }).then(setResult).catch(error => {
      if (!request.signal.aborted) setError(error.message);
    });
    return () => request.abort();
  }, [company]);

  if (error) return <p role="status">{error}</p>;
  if (!result?.profiles.length) return null;
  return <label>Imported profiles at {company}
    <select value={result.profiles.some(profile => profile.profile_url === current) ? current : ""}
      onChange={event => {
        const profile = result.profiles.find(item => item.profile_url === event.target.value);
        if (profile) choose(profile);
      }}>
      <option value="" disabled>Choose a contact</option>
      {result.profiles.map(profile => <option key={profile.profile_url} value={profile.profile_url}>
        {[profile.name, profile.title, profile.location].filter(Boolean).join(" · ")}
      </option>)}
    </select>
    <small>{result.profiles.length}{result.more ? "+" : ""} matches by employer. Check the profile for a connection to this opening.</small>
  </label>;
}
