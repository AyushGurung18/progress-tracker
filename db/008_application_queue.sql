ALTER TABLE shortlist.application_activity
  ADD COLUMN IF NOT EXISTS queue_checked_at timestamptz;

ALTER TABLE shortlist.application_activity DROP CONSTRAINT IF EXISTS application_activity_stage_check;
ALTER TABLE shortlist.application_activity ADD CONSTRAINT application_activity_stage_check
  CHECK (stage IN ('Queued','Ready','Attempting','Submitted','Needs input','Unconfirmed','Deferred','Closed'));
