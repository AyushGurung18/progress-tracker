CREATE TABLE IF NOT EXISTS shortlist.application_activity (
  owner_email text NOT NULL,
  url text NOT NULL,
  role text NOT NULL,
  employer text NOT NULL,
  location text NOT NULL,
  designation text NOT NULL CHECK (designation IN ('AI Engineering','Backend','Full-Stack','Frontend')),
  stage text NOT NULL CHECK (stage IN ('Queued','Attempting','Submitted','Needs input','Unconfirmed','Closed')),
  priority smallint NOT NULL DEFAULT 4,
  recipient text NOT NULL DEFAULT '',
  channel text NOT NULL DEFAULT '',
  materials text NOT NULL DEFAULT '',
  receipt text NOT NULL DEFAULT '',
  submitted_at timestamptz,
  follow_up_on date,
  history jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_email, url, role),
  CHECK (stage <> 'Submitted' OR (submitted_at IS NOT NULL AND receipt <> ''))
);

CREATE INDEX IF NOT EXISTS shortlist_application_activity_stage
  ON shortlist.application_activity (owner_email, stage, designation, priority, updated_at DESC);
