export const referralStages = ["Draft", "Contacted", "Replied", "Referred", "Closed"] as const;
export type ReferralStage = typeof referralStages[number];

export type ReferralTarget = {
  id: string; company: string; role: string; url: string; location?: string; hook?: string;
};
export type Referral = ReferralTarget & {
  name: string; source: string; message: string; stage: ReferralStage; updatedAt: string;
};

export function referralTarget(company: string, role: string, url = "", location = "", fallback = ""): ReferralTarget {
  return {
    id: (url || fallback || company + "|" + role).slice(0, 2048),
    company: company.trim().slice(0, 120), role: role.trim().slice(0, 160),
    url: url.slice(0, 2048), location: location.slice(0, 350),
  };
}

export function referralSearch(company: string, people: boolean) {
  const name = company.replace(/"/g, "").trim();
  const query = people
    ? 'site:linkedin.com/in "' + name + '" ("software engineer" OR "engineering manager" OR "talent acquisition")'
    : 'site:linkedin.com/posts "' + name + '" ("referral" OR "happy to refer" OR "we are hiring")';
  return "https://www.google.com/search?" + new URLSearchParams({ q: query });
}

export function referralMessage(target: ReferralTarget, name: string, sender: string, introduction = false) {
  const greeting = name.trim() ? "Hi " + name.trim().split(/\s+/)[0] + "," : "Hi,";
  const opening = target.hook || ("I’m interested in " + (target.role ? "the " + target.role + " role" : "engineering opportunities") + " at " + target.company + ".");
  const request = introduction
    ? "Could you point me to the person handling this opening or the best way to get my application reviewed?"
    : "If this looks like a fit and you’re comfortable, would you consider referring me or pointing me to the right person on the team?";
  return [greeting, opening, target.url ? "Opening: " + target.url : "", request,
    sender ? "Thanks,\n" + sender : "Thanks,"].filter(Boolean).join("\n\n");
}
