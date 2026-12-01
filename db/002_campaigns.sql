CREATE TABLE IF NOT EXISTS shortlist.outreach_campaigns (
  id uuid PRIMARY KEY,
  user_id text NOT NULL,
  draft jsonb NOT NULL,
  state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft','active','stopped','replied','interview','done','review')),
  sent_count integer NOT NULL DEFAULT 0 CHECK (sent_count BETWEEN 0 AND 3),
  first_day date,
  next_at timestamptz,
  thread_id text,
  last_message_id text,
  detail text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS shortlist_campaign_owner ON shortlist.outreach_campaigns (user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS shortlist_campaign_due ON shortlist.outreach_campaigns (user_id, next_at) WHERE state = 'active';

CREATE TABLE IF NOT EXISTS shortlist.outreach_resumes (
  user_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('Master','Frontend','Full-Stack','Backend','AI')),
  pdf bytea,
  filename text NOT NULL DEFAULT '',
  resume_text text NOT NULL DEFAULT '',
  pitch text NOT NULL DEFAULT '',
  portfolio text NOT NULL DEFAULT '',
  PRIMARY KEY (user_id, kind)
);

CREATE TABLE IF NOT EXISTS shortlist.outreach_mailboxes (
  user_id text PRIMARY KEY,
  address text NOT NULL,
  refresh_secret text NOT NULL,
  lease_id uuid,
  lease_until timestamptz,
  next_send_at timestamptz,
  watch_until timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS shortlist_mailbox_address ON shortlist.outreach_mailboxes (lower(address));

CREATE TABLE IF NOT EXISTS shortlist.outreach_send_log (
  campaign_id uuid NOT NULL REFERENCES shortlist.outreach_campaigns(id),
  user_id text NOT NULL,
  step integer NOT NULL,
  company_key text NOT NULL,
  domain text,
  company_day date NOT NULL,
  sender_day date NOT NULL,
  rfc_id text NOT NULL,
  state text NOT NULL DEFAULT 'reserved' CHECK (state IN ('reserved','sent','uncertain')),
  PRIMARY KEY (campaign_id, step),
  UNIQUE (user_id, company_key, company_day),
  UNIQUE (user_id, domain, company_day)
);

CREATE INDEX IF NOT EXISTS shortlist_campaign_sends_by_day ON shortlist.outreach_send_log (user_id, sender_day);
