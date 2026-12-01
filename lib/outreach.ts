export const leadStages = ["New", "Sent", "Replied", "Closed", "Do not contact"] as const;
export type LeadStage = typeof leadStages[number];

export type LeadFields = {
  name: string;
  company: string;
  role: string;
  email: string;
  campaign: string;
  source: string;
  stage: LeadStage;
  contactedOn: string;
  followUpOn: string;
  notes: string;
  subject: string;
  message: string;
};

export type Lead = LeadFields & { id: string };
export const leadFieldLimits = {
  name: 120, company: 120, role: 120, email: 254, campaign: 120, source: 400,
  contactedOn: 10, followUpOn: 10, notes: 6000, subject: 180, message: 6000,
} as const;

export function cleanEmail(raw: string) {
  const email = raw.trim();
  return email.length <= 254 && /^[^\s@<>,;?&#%]+@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,}$/i.test(email)
    ? email.toLowerCase()
    : "";
}

export function emptyLead(campaign = ""): LeadFields {
  return {
    name: "", company: "", role: "", email: "", campaign, source: "", stage: "New",
    contactedOn: "", followUpOn: "", notes: "", subject: "", message: "",
  };
}

export function initialDraft(lead: Lead, targetRole: string, sender: string) {
  const role = targetRole || "software engineering";
  const company = lead.company || "your team";
  const firstName = lead.name.trim().split(/\s+/)[0];
  return {
    subject: lead.subject || (role + " opportunities" + (lead.company ? " at " + lead.company : "")).slice(0, 180),
    message: lead.message || [
      firstName ? "Hi " + firstName + "," : "Hello,",
      "I’m exploring " + role + " opportunities and wanted to reach out about " + company + ".",
      "If there’s a team or opening that might be a fit, I’d be grateful for a pointer. I’d be happy to share my résumé and a short overview of my work.",
      sender ? "Thanks,\n" + sender : "Thanks,",
    ].join("\n\n"),
  };
}

export function mailLink(email: string, subject: string, message: string) {
  const recipient = cleanEmail(email);
  if (!recipient) return "";
  const address = encodeURIComponent(recipient).replace("%40", "@");
  return "mailto:" + address + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(message);
}
