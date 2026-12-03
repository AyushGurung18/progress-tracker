import { curatedSources } from "./collection-sources";
import { hiringContacts, recentHiringContacts } from "./hiring-contacts";
import { referralMessage, referralTarget } from "./referrals";
import type { Referral, ReferralTarget } from "./referrals";

type Route = {
  label: "Engineering contact" | "Hiring contact" | "Leadership contact" | "Team page" | "Apply through careers";
  name?: string;
  title?: string;
  source: string;
  profile?: string;
  note?: string;
  applyOnly?: boolean;
};

const warpBuild: Route = {
  label: "Apply through careers", name: "Surya Oruganti", title: "Founder",
  source: "https://www.warpbuild.com/jobs", applyOnly: true,
  note: "WarpBuild requires its application form and says that applications by email or LinkedIn are disqualified. The company site lists Member of Technical Staff.",
};

const routes: Record<string, Route> = {
  "Nickelfox Technologies": { label: "Hiring contact", name: "Seema Diwakr", title: "Job poster",
    source: "https://in.linkedin.com/in/seema-diwakr",
    note: "Her Full Stack Developer Intern post asks for immediate joining. Apply through the careers inbox listed under Hiring contacts." },
  BOLD: { label: "Hiring contact", name: "Gitika Sharma", title: "Shared the virtual hiring drive",
    source: "https://in.linkedin.com/in/gitikas",
    note: "Her profile links the 5 December virtual engineering drive. Check your fit for the Noida SDET roles and use the recruitment inbox." },
  "YES MADAM": { label: "Hiring contact", name: "Shivani Saxena", title: "Job poster",
    source: "https://in.linkedin.com/in/shivani-saxena-2312751a1",
    note: "She posted the Noida React Native opening, which asks for at least four years of experience." },
  HCLTech: { label: "Hiring contact", name: "Dimple Malik", title: "Job poster",
    source: "https://in.linkedin.com/jobs/view/frontend-developer-at-hcltech-4489748162",
    note: "The LinkedIn vacancy identifies her as the job poster and offers a message link." },
  "Urban Company": { label: "Hiring contact", name: "Anishka Tyagi", title: "Revamp SDE II job poster",
    source: "https://in.linkedin.com/jobs/view/software-development-engineer-%E2%80%93-ii-at-urban-company-4491324431",
    note: "The vacancy identifies her as the poster and provides a messaging route. Ask who handles the Revamp team’s hiring." },
  "Intigate Technologies": { label: "Engineering contact", name: "Karan Mishra", title: "Full-stack developer",
    source: "https://in.linkedin.com/in/karan-mishra-4b61502a4",
    note: "His public profile lists Intigate in Noida. Ask if he’s comfortable pointing you to the team hiring for this role." },
  Brainguru: { label: "Team page", source: "https://in.linkedin.com/company/brainguru",
    note: "The company page is an employee discovery route. The careers page also invites applications by email." },
  AlgoTest: { label: "Leadership contact", name: "Raghav Malik", title: "Founder and CEO",
    source: "https://www.ycombinator.com/companies/algotest",
    note: "YC still lists the role. The posting mentions an interview with the founder or team lead. Confirm current hiring before requesting an introduction." },
  Arpari: { label: "Hiring contact", name: "Alexandra Zwiener", title: "CEO and interview contact",
    source: "https://www.ycombinator.com/companies/arpari/jobs/P0ToXTK-full-stack-engineer-india",
    profile: "https://www.linkedin.com/in/alexandra-zwienerr",
    note: "The posting says Alexandra conducts the first and technical screens. Apply as an individual candidate." },
  Apollo: { label: "Leadership contact", name: "Tanmaay K", title: "Founder",
    source: "https://www.ycombinator.com/companies/apollo-3/jobs/pU6LGTh-js-web3-full-stack-engineer-yc-backed-web3-fintech-company",
    note: "YC names the founder and offers a direct application route. The role also asks for Solana and Rust experience." },
  WarpBuild: warpBuild,
  Granola: { label: "Engineering contact", name: "Jim Fisher", title: "Founding Engineer",
    source: "https://www.granola.ai/authors/jim",
    note: "Granola’s author page verifies his engineering role and links to his LinkedIn. Apply to the London role and check sponsorship with the hiring team." },
  "Depex Technologies": { label: "Leadership contact", name: "Mayank Kushwaha", title: "Founder",
    source: "https://in.linkedin.com/in/mayank-kushwaha-depex-technologies",
    note: "The vacancy calls for .NET and React. Its published HR inbox is the direct application route." },
  "Needl.ai": { label: "Leadership contact", name: "Vikram Srinivasan", title: "Co-founder and CEO",
    source: "https://needl.ai/about", note: "Use the engineering vacancy’s application instructions and ask for the Bengaluru platform team." },
  Vikgol: { label: "Leadership contact", name: "Harsh Vardhan Singh", title: "Founder and CEO",
    source: "https://www.vikgol.com/about-us", note: "The company says its engineers have four or more years of production experience." },
  "Meru Software": { label: "Team page", source: "https://www.merusoftware.com/company/",
    note: "The company describes its Hyderabad development team. The careers inbox can route a request for the full-stack hiring lead." },
  Runable: { label: "Engineering contact", name: "Saksham Sarda", title: "Co-founder and CTO",
    source: "https://runable.com/about", note: "The vacancy names Saksham for the introductory call. Include a relevant automation build." },
  "Amani Tech": { label: "Team page", source: "https://www.amanitech.com/careers",
    note: "This is an internal role, listed in August 2026. Ask whether it is still active before preparing a referral request." },
  "Unico Connect": { label: "Engineering contact", name: "Vasim Gujrati", title: "Solutions Architect, AI & Platforms",
    source: "https://unicoconnect.com/authors", note: "The company lists him on its AI team. Ask for the right contact for the Mumbai AI Engineer role." },
  ElectricPe: { label: "Leadership contact", name: "Avinash Sharma", title: "Founder and CEO",
    source: "https://electricpe.com/become-a-dealer", note: "Ask the careers inbox to route the application to the platform engineering team." },
  "SoftVue Technology": { label: "Leadership contact", name: "Shivam Kaware", title: "Founder and CEO",
    source: "https://softvuetechnology.in/about", note: "The advertised stack includes React, Next.js, TypeScript and PostgreSQL." },
  "SincroSys Solutions": { label: "Team page", source: "https://sincrosys.com/about.php",
    note: "The team page describes its engineering work. The published careers inbox is the best starting point for the senior role." },
  MNRATHI: { label: "Team page", source: "https://mnrathi.com/careers",
    note: "The careers page invites applicants to use the published inbox for its founder-led team." },
  "Braynix Studios": { label: "Engineering contact", name: "Pranjal Yadav", title: "Founder and technical lead",
    source: "https://braynix.in/team", note: "The careers page identifies Pranjal for the technical chat and asks applicants for proof of work." },
  Valura: { label: "Team page", source: "https://careers.valura.ai/13ea5e17-ea6e-427d-ae37-0831cfdb8699",
    note: "Use the AI Engineer posting’s careers inbox to ask for the hiring team." },
  Saaya: { label: "Leadership contact", name: "Shivam Chopra", title: "Founder and CEO",
    source: "https://saaya.ai/about", note: "The careers page lists direct founder involvement and routes applications to the published careers inbox." },
  Razorpay: { label: "Team page", source: "https://curlec.com/careers/",
    note: "The vacancy is on the Curlec team in Malaysia and requires fluency in Malay. Contact Curlec’s hiring team for this role." },
};

const contactTargets = [...recentHiringContacts.filter(contact => routes[contact.company]), ...hiringContacts].map(contact => ({
  ...referralTarget(contact.company, contact.vacancy, contact.vacancyUrl ?? contact.url, contact.location),
  hook: contact.hook,
}));
const contacted = new Set(contactTargets.map(target => target.company));
const openings: Record<string, string> = {
  "Depex Technologies": "I saw the React opening in Noida. My frontend work includes building React and TypeScript interfaces and integrating them with APIs.",
  "Needl.ai": "I’m interested in the Bengaluru platform role. I’ve built internal tools and worked on Python APIs and a RAG project.",
  Vikgol: "I’m interested in the full-stack opening and the team’s work on RAG pipelines. I’ve built React interfaces, Python APIs, and a RAG project.",
  "Meru Software": "I saw the Hyderabad full-stack role. I’ve built React and Next.js applications and worked with Python APIs and workflow automation.",
  Runable: "I’m interested in the Managed Services role. My experience building internal software and automating workflows is relevant to the work your team does.",
  "Amani Tech": "Is the internal platform role still open? I’ve worked with React, Next.js and internal applications and would be interested in the team.",
  "Unico Connect": "I saw the AI Engineer opening in Mumbai. I’ve built a Python RAG project and would be happy to share how I structured the retrieval.",
  ElectricPe: "I’m interested in the platform role working on retail operations and the charging app. I’ve built Next.js and TypeScript interfaces and integrated them with backend APIs.",
  "SoftVue Technology": "I’m interested in your full-stack opening. I’ve shipped React, Next.js and TypeScript interfaces and worked on internal apps and APIs.",
  "SincroSys Solutions": "I’d like to learn more about the full-stack work at SincroSys. My work includes React and Next.js applications, backend integrations, and workflow automation.",
  MNRATHI: "I saw your full-stack opening and would like to learn more about the internal and client tools the team builds. I’ve worked with Next.js, TypeScript and automation.",
  "Braynix Studios": "I’m interested in the Next.js and TypeScript opening. I can share a shipped React project and explain one technical trade-off I made building it.",
  Valura: "I’m interested in the AI Engineer role. I’ve built a Python RAG project and can share an example of the API and retrieval work.",
  Saaya: "I’m interested in the platform opening and its backend work on AI agents. I’ve built Python APIs and worked on workflow automation and a RAG project.",
};
export const auditedReferrals: ReferralTarget[] = [
  ...contactTargets,
  ...curatedSources.filter(source => !contacted.has(source.company)).map(source =>
    ({ ...referralTarget(source.company, source.title, source.url, source.location), hook: openings[source.company] })),
  { ...referralTarget("Razorpay", "Solutions Consultant", "https://job-boards.greenhouse.io/razorpaysoftwareprivatelimited/jobs/4721391005", "Malaysia"),
    hook: "I saw Curlec’s Solutions Consultant posting and would like to understand how the team works with merchants on payments integrations." },
];

export function referralRoute(target: Pick<ReferralTarget, "company" | "role">): Route | undefined {
  if (target.company.trim().toLowerCase() === "warpbuild") return warpBuild;
  return auditedReferrals.some(item => item.company === target.company && item.role === target.role)
    ? routes[target.company] : undefined;
}

export function reviewedDrafts(sender: string): Referral[] {
  const updatedAt = new Date().toISOString();
  return auditedReferrals.flatMap(target => {
    const route = referralRoute(target);
    if (!route || route.applyOnly) return [];
    const name = route.name ?? "";
    return [{ ...target, name, source: route.profile ?? route.source, stage: "Draft", updatedAt,
      message: referralMessage(target, name, sender, route.label !== "Engineering contact") }];
  });
}
