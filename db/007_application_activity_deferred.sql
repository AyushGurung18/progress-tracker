ALTER TABLE shortlist.application_activity DROP CONSTRAINT IF EXISTS application_activity_stage_check;
ALTER TABLE shortlist.application_activity ADD CONSTRAINT application_activity_stage_check
  CHECK (stage IN ('Queued','Attempting','Submitted','Needs input','Unconfirmed','Deferred','Closed'));
