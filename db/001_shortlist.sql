CREATE SCHEMA IF NOT EXISTS shortlist;

CREATE TABLE IF NOT EXISTS shortlist.workspaces (
  user_id text PRIMARY KEY,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  workspace jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS shortlist.job_alert_state (
  id integer PRIMARY KEY CHECK (id = 1),
  data jsonb NOT NULL DEFAULT '{"watches":{}}'::jsonb,
  lease_id uuid,
  lease_until timestamptz
);

INSERT INTO shortlist.job_alert_state (id) VALUES (1) ON CONFLICT DO NOTHING;
