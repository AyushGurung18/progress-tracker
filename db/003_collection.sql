CREATE TABLE IF NOT EXISTS shortlist.collection_boards (
  id text PRIMARY KEY,
  provider text NOT NULL,
  slug text NOT NULL,
  company text NOT NULL
);

ALTER TABLE shortlist.collection_boards ADD COLUMN IF NOT EXISTS enabled boolean NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS shortlist.collection_runs (
  id uuid PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS shortlist_one_collection_run ON shortlist.collection_runs ((1)) WHERE finished_at IS NULL;

CREATE TABLE IF NOT EXISTS shortlist.collection_tasks (
  run_id uuid NOT NULL REFERENCES shortlist.collection_runs(id) ON DELETE CASCADE,
  board_id text NOT NULL REFERENCES shortlist.collection_boards(id),
  stage text NOT NULL DEFAULT 'queued' CHECK (stage IN ('queued','fetching','saving','done','failed')),
  lease_id uuid,
  lease_until timestamptz,
  listed integer NOT NULL DEFAULT 0,
  matched integer NOT NULL DEFAULT 0,
  with_email integer NOT NULL DEFAULT 0,
  detail text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (run_id, board_id)
);

CREATE INDEX IF NOT EXISTS shortlist_collection_task_stage ON shortlist.collection_tasks (run_id, stage, board_id);

CREATE TABLE IF NOT EXISTS shortlist.collection_jobs (
  id text PRIMARY KEY,
  board_id text NOT NULL REFERENCES shortlist.collection_boards(id),
  company text NOT NULL,
  title text NOT NULL,
  location text NOT NULL,
  url text NOT NULL UNIQUE,
  source_date timestamptz,
  date_label text NOT NULL,
  source_run uuid NOT NULL REFERENCES shortlist.collection_runs(id),
  first_seen timestamptz NOT NULL DEFAULT now(),
  sort_at timestamptz NOT NULL DEFAULT now(),
  open boolean NOT NULL DEFAULT true,
  matched boolean NOT NULL DEFAULT false,
  email text NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS shortlist_collection_recent ON shortlist.collection_jobs (sort_at DESC, id DESC) WHERE open;
CREATE INDEX IF NOT EXISTS shortlist_collection_matched ON shortlist.collection_jobs (sort_at DESC, id DESC) WHERE open AND matched;
CREATE INDEX IF NOT EXISTS shortlist_collection_contact_ready ON shortlist.collection_jobs (sort_at DESC, id DESC) WHERE open AND email <> '';
CREATE INDEX IF NOT EXISTS shortlist_collection_board_open ON shortlist.collection_jobs (board_id) WHERE open;
