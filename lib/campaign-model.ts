export const roleKinds = ["Frontend", "Full-Stack", "Backend", "AI"] as const;
export const resumeKinds = ["Master", ...roleKinds] as const;
export type RoleKind = typeof roleKinds[number];
export type ResumeKind = typeof resumeKinds[number];
export const dayOffsets = [0, 3, 8] as const;

export type Draft = {
  applicationId: string; url: string; company: string; role: string; description: string;
  skills: string; painPoints: string; kind: RoleKind; domain: string;
  name: string; contactRole: string; linkedin: string; email: string; emailConfirmed: boolean;
  timezone: string; subject: string; opening: string; bump: string; valueAdd: string; attachResume: boolean;
};
export type Campaign = {
  id: string; draft: Draft; state: "draft" | "active" | "stopped" | "replied" | "interview" | "done" | "review";
  sent_count: number; next_at: string | null; detail: string; thread_id: string | null;
};
export type ResumeEntry = { kind: ResumeKind; filename: string; pitch: string; portfolio: string; has_text: boolean };

export const initialDraft: Draft = {
  applicationId: "", url: "", company: "", role: "", description: "", skills: "", painPoints: "",
  kind: "Full-Stack", domain: "", name: "", contactRole: "", linkedin: "", email: "",
  emailConfirmed: false, timezone: "Asia/Kolkata", subject: "", opening: "", bump: "", valueAdd: "", attachResume: true,
};

export function guessEmails(name: string, domain: string) {
  const parts = name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/\s+/)
    .map(part => part.replace(/[^a-z]/g, "")).filter(Boolean);
  if (!parts.length || !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(domain)) return [];
  const first = parts[0], last = parts.at(-1)!;
  return [...new Set(parts.length > 1 ? [first, first + "." + last, first[0] + last, first + last] : [first])]
    .map(local => local + "@" + domain.toLowerCase());
}

export function roleKind(title: string): RoleKind {
  if (/\b(?:front[\s-]?end|ui engineer)\b/i.test(title)) return "Frontend";
  if (/\bfull[\s-]?stack\b/i.test(title)) return "Full-Stack";
  if (/\b(?:ai|gen[\s-]?ai|llm|machine learning|applied scientist|ml engineer)\b/i.test(title)) return "AI";
  if (/\b(?:back[\s-]?end|platform engineer|infrastructure|software (?:development engineer|engineer|developer)|sde|swe)\b/i.test(title)) return "Backend";
  return "Full-Stack";
}

export function campaignStatus(campaign: Campaign) {
  if (campaign.state === "replied") return "Replied";
  if (campaign.state === "interview") return "Interview";
  if (campaign.state === "review") return "Needs review";
  if (campaign.state === "stopped") return "Stopped";
  if (campaign.state === "done") return "Follow-up 2 sent";
  if (campaign.state === "active" && !campaign.sent_count) return "Scheduled";
  return ["To contact", "Emailed", "Follow-up 1 sent", "Follow-up 2 sent"][campaign.sent_count] ?? "To contact";
}
