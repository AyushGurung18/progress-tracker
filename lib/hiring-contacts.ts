type HiringContact = {
  company: string;
  vacancy: string;
  location: string;
  name: string;
  role: string;
  source: string;
  url: string;
  hook: string;
  email?: string;
  vacancyUrl?: string;
  note?: string;
  subject?: string;
  applyOnly?: boolean;
};

export const recentHiringContacts: HiringContact[] = [
  {
    company: "Elip", vacancy: "Software Engineer Intern", location: "Sector 52, Gurugram · On-site",
    name: "Gaurav Luhariwala", role: "Job poster", source: "Elip job posting on LinkedIn",
    url: "https://in.linkedin.com/jobs/view/software-engineer-intern-6-months-ppo-at-elip-4495080985",
    vacancyUrl: "https://app.tryelip.ai/jobs/PsnWr", applyOnly: true,
    note: "Apply by 5 December 2026. Six months, ₹75,000 per month, with a possible PPO. Open to India-based students and recent graduates.",
    hook: "I’m interested in building agent workflows and search at Elip. I’ve built a Python RAG project and worked on workflow automation.",
  },
  {
    company: "Nickelfox Technologies", vacancy: "Full Stack Developer Intern", location: "Sector 62, Noida · On-site",
    name: "Seema Diwakr", role: "Recruiter who posted the opening", source: "LinkedIn recruiter post",
    url: "https://in.linkedin.com/in/seema-diwakr", email: "careers@nickelfox.com",
    note: "Three months, immediate joining, possible PPO. The recruiter lists React, Python and Node.js. Check availability with the hiring inbox.",
    hook: "I’m interested in the Noida full-stack internship. I’ve built React interfaces and Python API integrations and would be happy to share a project.",
  },
  {
    company: "Neolytix", vacancy: "Associate – AI & Automation Developer", location: "Gurugram · On-site",
    name: "", role: "Employer application", source: "Neolytix careers posting",
    url: "https://careers.neolytix.com/apply/t4EzWSQ646/Associate-AI-Automation-Developer", applyOnly: true,
    note: "1–2 years post-graduation. Python, FastAPI, React, RAG and n8n. The post lists a 1:30–10:30 PM IST shift with some flexibility.",
    hook: "I’m interested in building AI tools for healthcare operations. My work includes Python APIs, workflow automation and a RAG project.",
  },
  {
    company: "Bhivo", vacancy: "Software Engineer, Full Stack", location: "New Delhi · On-site",
    name: "", role: "Employer application", source: "Bhivo hiring post on LinkedIn",
    url: "https://in.linkedin.com/company/bhivo",
    vacancyUrl: "https://bhivo.com/careers/software-engineer-full-stack", applyOnly: true,
    note: "Apply by 24 December 2026. 2–5 years. React, Python and PostgreSQL for HR and payroll products. Req ID BHV-CS-0088.",
    hook: "I’m interested in building enterprise workflows across React interfaces, Python services and APIs. My experience includes internal tools and workflow automation.",
  },
  {
    company: "BOLD", vacancy: "SDET / QA Virtual Hiring Drive", location: "Sector 135, Noida · Hybrid",
    name: "Gitika Sharma", role: "Shared the hiring drive", source: "LinkedIn hiring-drive post",
    url: "https://in.linkedin.com/in/gitikas", email: "recruiting@bold.com",
    subject: "5 December 2026 virtual hiring drive – SDET / QA",
    note: "Virtual drive on 5 December 2026. The SDET post asks for 2.5–6.5 years and prefers immediate joiners. Use the recruitment inbox for the drive.",
    hook: "I saw BOLD’s virtual hiring drive and am interested in software testing and automation for the product engineering team.",
  },
  {
    company: "Girikon", vacancy: "Full Stack Developer (Girik1071)", location: "Noida",
    name: "", role: "Careers inbox", source: "Girikon careers posting",
    url: "https://www.girikon.com/career/", email: "careers@girikon.com",
    subject: "Girik1071 – Full Stack Developer application",
    note: "Girikon lists the vacancy on its careers page and asks applicants to include the job code in the email subject.",
    hook: "I’m interested in the Noida Full Stack Developer opening. My work includes React applications, API integrations and workflow automation.",
  },
  {
    company: "Stryker", vacancy: "Software Engineer – Full Stack Developer", location: "Gurugram · Hybrid",
    name: "", role: "Employer application", source: "Stryker careers posting",
    url: "https://careers.stryker.com/software-engineer-full-stack-developer/job/AA52DC70A89C4B6AA96B301A64D7300F",
    applyOnly: true, note: "Req ID R573556. The employer asks for 2–5 years and lists work on web and cloud applications.",
    hook: "I’m interested in the full-stack engineering role and would like to share a project showing my work across a React interface and API integrations.",
  },
  {
    company: "YES MADAM", vacancy: "React Native Developer", location: "Sector 63, Noida · On-site",
    name: "Shivani Saxena", role: "Recruiter who posted the opening", source: "LinkedIn recruiter post",
    url: "https://in.linkedin.com/in/shivani-saxena-2312751a1",
    note: "4+ years. Product-company experience preferred. Contact the recruiter through the recent post on her profile.",
    hook: "I saw your Noida React Native vacancy and would like to ask about the mobile product team and the experience you’re looking for.",
  },
  {
    company: "HCLTech", vacancy: "Frontend Developer", location: "Noida",
    name: "Dimple Malik", role: "Job poster", source: "HCLTech job posting on LinkedIn",
    url: "https://in.linkedin.com/jobs/view/frontend-developer-at-hcltech-4489748162",
    note: "4–7 years. Next.js App Router, React, MSAL, charting and form-heavy interfaces. LinkedIn offers a route to message the poster.",
    hook: "I’m interested in the frontend opening and its focus on Next.js and React. I’ve built production React interfaces and worked on internal applications.",
  },
  {
    company: "Microcom", vacancy: "Generative AI Engineer – LLM, RAG, Python", location: "Remote from India",
    name: "", role: "Careers inbox", source: "Employer post on Hacker News",
    url: "https://news.ycombinator.com/item?id=50723810", email: "careers@microcom.ca",
    subject: "A01-IN – Generative AI Engineer application (Hacker News)",
    note: "3+ years. ₹12–22 lakh per year as posted. Python, SQL and end-to-end RAG. Include a portfolio and check the shift and weekend rotation in the post.",
    hook: "I saw the A01-IN opening on Hacker News. I’ve built a Python RAG project and worked on API integrations and workflow automation.",
  },
  {
    company: "InterviewSparrow", vacancy: "Software Developer (MERN)", location: "Remote from India",
    name: "", role: "Employer application", source: "InterviewSparrow careers posting",
    url: "https://interviewsparrow.ai/careers/software-developer", applyOnly: true,
    note: "₹15–25 lakh per year. The company lists no minimum years of experience and asks for projects using MongoDB, Express, React and Node.",
    hook: "I’m interested in building the interview product’s React interfaces and API integrations. I’ve also built a Python RAG project and am interested in learning the team’s LLM workflow.",
  },
  {
    company: "InterviewSparrow", vacancy: "Staff Software Engineer (MERN + LangChain)", location: "Remote from India",
    name: "", role: "Employer application", source: "Employer post on Hacker News",
    url: "https://news.ycombinator.com/item?id=50719210",
    vacancyUrl: "https://interviewsparrow.ai/careers/staff-software-engineer", applyOnly: true,
    note: "Staff-level role leading a small team. React, Node, MongoDB and LangChain. The employer post lists ₹45–65 lakh per year.",
    hook: "I saw the role on Hacker News and was interested in the work on interview scoring, evaluation and agent workflows.",
  },
  {
    company: "We The Flywheel", vacancy: "Agentic QA Engineer", location: "Remote worldwide · Contract",
    name: "", role: "Employer application", source: "Employer post on Hacker News",
    url: "https://news.ycombinator.com/item?id=50716636",
    vacancyUrl: "https://wetheflywheel.com/en/careers/agentic-qa-engineer/", applyOnly: true,
    note: "10–20 hours per week. QA for AI-built products, including testing real sign-up, checkout and form flows.",
    hook: "I saw the contract role on Hacker News. I’ve worked on web applications and workflow automation and am interested in validating real user journeys.",
  },
];

export const communityHiringSources = [
  {
    title: "r/developersIndia · December hiring megathread",
    url: "https://www.reddit.com/r/developersIndia/comments/1y9tvag/whos_hiring_monthly_megathread_december_2026/",
    note: "Watch for employer posts with a company name and a public application link. Verify listings through the employer before sharing your résumé.",
  },
  {
    title: "r/FresherTechJobsIndia · Community member sharing openings",
    url: "https://www.reddit.com/r/FresherTechJobsIndia/comments/1y8ywrn/happy_to_share_opportunities_as_a_way_to_pay/",
    note: "The author offered to share openings and replied to NCR full-stack and AI requests. Comment with your role and location. The author asks people to keep résumés private.",
  },
  {
    title: "r/RemotePython · Intermediate Python Engineer",
    url: "https://www.reddit.com/r/remotepython/comments/1y4o0pd/hiring_remote_python_engineer_intermediate/",
    note: "24 November post for an unnamed employer using FastAPI, Django and AWS. Confirm the company, whether it still has an opening, and whether it can hire in India.",
  },
];

export const hiringContacts: HiringContact[] = [
  {
    company: "Urban Company", vacancy: "Software Development Engineer II", location: "Gurugram",
    name: "Anishka Tyagi", role: "Job poster", source: "Employer posting on LinkedIn",
    url: "https://in.linkedin.com/jobs/view/software-development-engineer-%E2%80%93-ii-at-urban-company-4491324431",
    hook: "The Revamp role caught my attention because it combines backend product work with applied AI. I build internal apps and workflow automation and have built a RAG project with Python.",
  },
  {
    company: "Intigate Technologies", vacancy: "Full Stack Developer", location: "Noida",
    name: "", role: "Hiring inbox", source: "Employer application instructions", email: "hr@intigate.in",
    url: "https://www.intigatetechnologies.com/jobs/full-stack-developer/",
    hook: "I’m interested in your Full Stack Developer role. I’ve built production React interfaces and worked across API integrations and internal workflows, and I’d like to learn more about your frontend and backend work.",
  },
  {
    company: "Brainguru", vacancy: "Full Stack Developer", location: "Noida",
    name: "", role: "Hiring inbox", source: "Employer careers page", email: "careers@brainguru.in",
    url: "https://www.brainguru.in/careers/",
    hook: "I’m applying for the Full Stack Developer opening in Noida. My work includes React and Next.js frontend development, Python APIs, and automation for internal teams.",
  },
  {
    company: "AlgoTest", vacancy: "Founding Full Stack Engineer", location: "Delhi",
    name: "Raghav Malik", role: "Founder and CEO", source: "Founder listed on the YC vacancy",
    url: "https://www.ycombinator.com/companies/algotest/jobs/8WmJHTX-founding-full-stack-engineer",
    hook: "I saw AlgoTest’s full-stack opening focused on React, Next.js, and Python services. I’ve built React and Next.js applications and worked on Python APIs and internal tooling.",
  },
  {
    company: "Arpari", vacancy: "Full Stack Engineer", location: "Remote from India",
    name: "Alexandra Zwiener", role: "CEO", source: "CEO listed on the YC vacancy",
    url: "https://www.ycombinator.com/companies/arpari/jobs/P0ToXTK-full-stack-engineer-india",
    hook: "I’m interested in the India-based full-stack contract. I’ve shipped React interfaces and built Python API integrations and workflow tools, which are the parts of the role I’d be most ready to contribute to.",
  },
  {
    company: "Apollo", vacancy: "JS/Web3 Full Stack Engineer", location: "Bengaluru or remote from India",
    name: "Tanmaay K", role: "Founder", source: "Founder listed on the YC vacancy",
    url: "https://www.ycombinator.com/companies/apollo-3/jobs/pU6LGTh-js-web3-full-stack-engineer-yc-backed-web3-fintech-company",
    hook: "I saw the opening for a full-stack engineer. I’ve built React and Next.js applications in TypeScript and can bring hands-on experience owning features across the UI and APIs.",
  },
  {
    company: "WarpBuild", vacancy: "Member of Technical Staff", location: "Remote from India",
    name: "Surya Oruganti", role: "Founder", source: "Employer application instructions",
    url: "https://www.warpbuild.com/jobs",
    hook: "I’m interested in WarpBuild’s work on CI and AI automation. I’ve built internal software and workflow automation and can share an example of how I took an application from implementation through day-to-day use.",
  },
  {
    company: "Granola", vacancy: "Product Engineer (Full Stack)", location: "London, United Kingdom",
    name: "", role: "Company hiring contact", source: "Company invitation to engineering applicants", email: "hey@granola.so",
    url: "https://www.granola.ai/company", vacancyUrl: "https://www.granola.ai/jobs/product-engineer-full-stack",
    hook: "I’m interested in your full-stack product engineering role. I’ve built React and Next.js interfaces, Python APIs, and a RAG project, and I’m drawn to Granola’s work turning meeting context into useful workflows.",
  },
];
