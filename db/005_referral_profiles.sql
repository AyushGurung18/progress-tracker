CREATE TABLE IF NOT EXISTS shortlist.referral_profiles (
  user_id text NOT NULL,
  profile_url text NOT NULL,
  name text NOT NULL,
  title text NOT NULL,
  company text NOT NULL,
  company_key text NOT NULL,
  location text NOT NULL,
  PRIMARY KEY (user_id, profile_url)
);

CREATE INDEX IF NOT EXISTS shortlist_referral_profiles_employer
  ON shortlist.referral_profiles (user_id, company_key, name, profile_url);
