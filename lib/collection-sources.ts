export type BoardSource = { provider: "greenhouse" | "ashby" | "lever" | "curated" | "smartrecruiters" | "employer" | "himalayas" | "arbeitnow" | "remoteok"; slug: string; company: string };
function sources(provider: BoardSource["provider"], names: string) {
  return names.trim().split("\n").map(line => {
    const [slug, company] = line.trim().split("|");
    return { provider, slug, company };
  });
}

export const collectionSources = [
  ...sources("greenhouse", `
gitlab|GitLab
stripe|Stripe
fivetran|Fivetran
mongodb|MongoDB
elastic|Elastic
groww|Groww
cloudflare|Cloudflare
datadog|Datadog
databricks|Databricks
snowflake|Snowflake
rubrik|Rubrik
redhat|Red Hat
purestorage|Pure Storage
confluent|Confluent
cockroachlabs|Cockroach Labs
couchbase|Couchbase
hashicorp|HashiCorp
nutanix|Nutanix
paloaltonetworks|Palo Alto Networks
sentinelone|SentinelOne
zscaler|Zscaler
netskope|Netskope
okta|Okta
qualys|Qualys
crowdstrike|CrowdStrike
druva|Druva
commvault|Commvault
tenableinc|Tenable
rapid7|Rapid7
snyk|Snyk
gitguardian|GitGuardian
sonarsource|Sonar
newrelic|New Relic
dynatrace|Dynatrace
sumologic|Sumo Logic
pagerduty|PagerDuty
grafanalabs|Grafana Labs
contentful|Contentful
airtable|Airtable
segment|Segment
twilio|Twilio
sendbird|Sendbird
vonage|Vonage
zoom|Zoom
dropbox|Dropbox
boxinc|Box
webflow|Webflow
intercom|Intercom
hubspotjobs|HubSpot
klaviyo|Klaviyo
duolingo|Duolingo
reddit|Reddit
discord|Discord
roblox|Roblox
twitch|Twitch
airbnb|Airbnb
bookingcom|Booking.com
tripadvisor|Tripadvisor
kayak|KAYAK
agoda|Agoda
expediagroup|Expedia Group
groupon|Groupon
deliveroo|Deliveroo
doordash|DoorDash
instacart|Instacart
faire|Faire
affirm|Affirm
chime|Chime
plaid|Plaid
adyen|Adyen
checkoutcom|Checkout.com
nium|Nium
razorpaysoftwareprivatelimited|Razorpay
cloudsek|CloudSEK
alteradigitalhealthindia|Altera Digital Health India
omakaseai|Omakase.ai
payoneer|Payoneer
wise|Wise
navi|Navi
slice|slice
dreamsports|Dream Sports
apna|Apna
clevertap|CleverTap
cultfit|cult.fit
phonepe|PhonePe
coinbase|Coinbase
block|Block
robinhood|Robinhood
wealthsimple|Wealthsimple
kraken|Kraken
circle|Circle
okx|OKX
bitgo|BitGo
rippling|Rippling
deel|Deel
remotecom|Remote
gusto|Gusto
bamboohr|BambooHR
greenhouse|Greenhouse
sproutsocial|Sprout Social
yotpo|Yotpo
asana|Asana
miro|Miro
figma|Figma
canva|Canva
eventbrite|Eventbrite
gitkraken|GitKraken
digitalocean|DigitalOcean
netlify|Netlify
launchdarkly|LaunchDarkly
circleci|CircleCI
harnessinc|Harness
postman|Postman
workato|Workato
mulesoft|MuleSoft
uipath|UiPath
automationanywhere|Automation Anywhere
celonis|Celonis
c3ai|C3 AI
cognite|Cognite
palantir|Palantir
assemblyai|AssemblyAI
scaleai|Scale AI
anthropic|Anthropic
mistralai|Mistral AI
huggingface|Hugging Face
xai|xAI
purestorage|Pure Storage
waymo|Waymo
zoox|Zoox
aurorainnovation|Aurora
andurilindustries|Anduril
nuro|Nuro
weride|WeRide
procore|Procore
samsara|Samsara
verkada|Verkada
toast|Toast
squarespace|Squarespace
wix|Wix
unity3d|Unity
`),
  ...sources("ashby", `
notion|Notion
supabase|Supabase
linear|Linear
replit|Replit
openai|OpenAI
ramp|Ramp
ripple|Ripple
zapier|Zapier
coinlist|CoinList
perplexity|Perplexity
cursor|Cursor
cohere|Cohere
fathom|Fathom
clay|Clay
mercury|Mercury
brex|Brex
togetherai|Together AI
fireworksai|Fireworks AI
baseten|Baseten
modal|Modal
temporal|Temporal
neon|Neon
airbyte|Airbyte
clickhouse|ClickHouse
pinecone|Pinecone
weaviate|Weaviate
sourcegraph|Sourcegraph
kapa.ai|Kapa.ai
mintlify|Mintlify
motherduck|MotherDuck
billiontoone|BillionToOne
imprint|Imprint
langchain|LangChain
sierra|Sierra
glean|Glean
cognition|Cognition
vercel|Vercel
browserbase|Browserbase
rational|Rational
webflow|Webflow
`),
  ...sources("lever", `
atlassian|Atlassian
spotify|Spotify
binance|Binance
figma|Figma
palantir|Palantir
swiggy|Swiggy
cred|CRED
browserstack|BrowserStack
chargebee|Chargebee
cashfree|Cashfree Payments
moengage|MoEngage
meesho|Meesho
navi|Navi
turing|Turing
sourcegraph|Sourcegraph
workato|Workato
canonical|Canonical
cloudinary|Cloudinary
safetyculture|SafetyCulture
rubrik|Rubrik
whatfix|Whatfix
brillio-2|Brillio
hevodata|Hevo Data
safe|Safe Security
dreamsports|Dream Sports
slice|slice
plaid|Plaid
couchbase|Couchbase
vanta|Vanta
netflix|Netflix
sentry|Sentry
riverside|Riverside
`),
];

export const ncrBoards = [
  ...sources("smartrecruiters", `
Nagarro1|Nagarro
SopraSteria1|Sopra Steria
WNSGlobalServices144|WNS
AECOM2|AECOM
Ramboll3|Ramboll
TurnerTownsend|Turner & Townsend
Assystem|Assystem
EgisGroup|Egis
BoschGroup|Bosch
Eurofins|Eurofins
NielsenIQ|NielsenIQ
AveryDennison|Avery Dennison
QIMA|QIMA
Intuitive|Intuitive
Wizikey|Wizikey
Experian|Experian
ixigo|ixigo
VizExperts|VizExperts
SGS|SGS
InformaGroupPlc|Informa
`),
  ...sources("greenhouse", `
saucelabs|Sauce Labs
bitwarden|Bitwarden
konradgroup|Konrad Group
payoneer|Payoneer
alphasense|AlphaSense
anaplan|Anaplan
dunnhumby|dunnhumby
zscaler|Zscaler
agoda|Agoda
mongodb|MongoDB
towerresearchcapital|Tower Research Capital
`),
  ...sources("lever", `
brevo|Brevo
shyftlabs|ShyftLabs
`),
];

export const internationalBoards: BoardSource[] = [
  { provider: "himalayas", slug: "india", company: "Himalayas" },
  { provider: "remoteok", slug: "remote", company: "Remote OK" },
  { provider: "arbeitnow", slug: "germany", company: "Arbeitnow Germany" },
  { provider: "arbeitnow", slug: "uk", company: "Arbeitnow UK" },
];

export const curatedSources = [
  { company: "Intigate Technologies", slug: "intigate-noida", title: "Full Stack Developer", location: "Noida, India", email: "hr@intigate.in", url: "https://www.intigatetechnologies.com/jobs/full-stack-developer/" },
  { company: "Brainguru", slug: "brainguru-noida", title: "Full Stack Developer", location: "Noida, India", email: "careers@brainguru.in", url: "https://www.brainguru.in/careers/" },
  { company: "Depex Technologies", slug: "depex-india", title: ".NET React.js Developer", location: "Noida / Bengaluru, India", email: "hr@depextechnologies.com", url: "https://depextechnologies.com/career/" },
  { company: "Needl.ai", slug: "needl", title: "Software Engineer (Platform)", location: "Bengaluru, hybrid", email: "careers@needl.ai", url: "https://needl.ai/careers/software-engineer-platform" },
  { company: "Vikgol", slug: "vikgol", title: "Full Stack Engineer", location: "Remote / Bengaluru", email: "careers@vikgol.com", url: "https://www.vikgol.com/careers" },
  { company: "Meru Software", slug: "meru", title: "Full-Stack Web & App Developer", location: "Hyderabad, India", email: "careers@merusoftware.com", url: "https://www.merusoftware.com/careers/" },
  { company: "Runable", slug: "runable", title: "Software Engineer (Managed Services)", location: "Bengaluru, on-site", email: "team@runable.com", url: "https://runable.com/careers/software-engineer-managed-services" },
  { company: "Amani Tech", slug: "amani", title: "Full-Stack Developer (Internal Platform)", location: "Remote, India", email: "careers@amanitech.in", url: "https://www.amanitech.com/careers/full-stack-developer-internal" },
  { company: "Unico Connect", slug: "unico", title: "AI Engineer", location: "Mumbai, India", email: "careers@unicoconnect.com", url: "https://unicoconnect.com/careers/ai-engineer" },
  { company: "ElectricPe", slug: "electricpe", title: "Full-Stack Engineer, Platform", location: "Remote, India", email: "careers@electricpe.com", url: "https://www.electricpe.com/careers/fullstack-engineer-platform" },
  { company: "SoftVue Technology", slug: "softvue", title: "Full Stack Developer", location: "Pune / Remote", email: "careers@softvuetechnology.in", url: "https://softvuetechnology.in/careers" },
  { company: "SincroSys Solutions", slug: "sincrosys", title: "Senior Full-Stack Engineer", location: "Hyderabad / Remote", email: "careers@sincrosyssolutions.com", url: "https://sincrosys.com/careers.php" },
  { company: "MNRATHI", slug: "mnrathi", title: "Full Stack Developer - Node.js / Next.js", location: "Remote, India", email: "careers@mnrathi.com", url: "https://www.mnrathi.com/careers" },
  { company: "Braynix Studios", slug: "braynix", title: "Senior Full-Stack Engineer (Next.js & TypeScript)", location: "Remote, India / Kanpur", email: "braynixstudios@gmail.com", url: "https://braynix.in/careers" },
  { company: "Valura", slug: "valura", title: "AI Engineer", location: "India", email: "careers@valura.ai", url: "https://careers.valura.ai/13ea5e17-ea6e-427d-ae37-0831cfdb8699" },
  { company: "Saaya", slug: "saaya", title: "Senior Backend Engineer (Platform)", location: "Bengaluru / Remote India", email: "careers@saaya.ai", url: "https://saaya.ai/careers" },
];

export function boardKey(source: BoardSource) { return source.provider + ":" + source.slug; }
