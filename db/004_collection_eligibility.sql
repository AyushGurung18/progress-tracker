ALTER TABLE shortlist.collection_jobs ADD COLUMN IF NOT EXISTS market text NOT NULL DEFAULT '';
ALTER TABLE shortlist.collection_jobs ADD COLUMN IF NOT EXISTS remote_status text NOT NULL DEFAULT '';
ALTER TABLE shortlist.collection_jobs ADD COLUMN IF NOT EXISTS visa_sponsorship boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS shortlist_collection_remote_india ON shortlist.collection_jobs (sort_at DESC, id DESC)
  WHERE open AND remote_status = 'india';
CREATE INDEX IF NOT EXISTS shortlist_collection_visa ON shortlist.collection_jobs (sort_at DESC, id DESC)
  WHERE open AND visa_sponsorship;
