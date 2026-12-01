export const educationVisaSchema = `
CREATE TABLE education_visa_offerings (
  _id text PRIMARY KEY, country text NOT NULL, title text NOT NULL, description text NOT NULL,
  checklist jsonb NOT NULL CHECK (jsonb_typeof(checklist) = 'array' AND jsonb_array_length(checklist) BETWEEN 1 AND 16),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived'))
);
CREATE INDEX education_visa_public_idx ON education_visa_offerings (country, title, _id) WHERE status = 'published';

CREATE TABLE education_visa_cases (
  _id text PRIMARY KEY, user_id text NOT NULL REFERENCES users, offering_id text NOT NULL REFERENCES education_visa_offerings,
  title text NOT NULL, country text NOT NULL, mode text NOT NULL CHECK (mode IN ('test', 'live')),
  status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'quoted', 'active', 'submitted', 'decided', 'cancelled', 'refunded')),
  current_quote_id text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (_id, user_id)
);
CREATE UNIQUE INDEX education_visa_current_case_idx ON education_visa_cases (user_id, offering_id, mode)
  WHERE status NOT IN ('cancelled', 'refunded');
CREATE INDEX education_visa_user_cases_idx ON education_visa_cases (user_id, updated_at DESC);

CREATE TABLE education_visa_quotes (
  _id text PRIMARY KEY, case_id text NOT NULL, user_id text NOT NULL, actor_id text NOT NULL REFERENCES users,
  FOREIGN KEY (case_id, user_id) REFERENCES education_visa_cases (_id, user_id),
  UNIQUE (_id, case_id), UNIQUE (_id, user_id),
  amount_paise integer NOT NULL CHECK (amount_paise BETWEEN 100 AND 100000000), expires_at timestamptz NOT NULL, note text
);
CREATE INDEX education_visa_quote_case_idx ON education_visa_quotes (case_id);
ALTER TABLE education_visa_cases ADD FOREIGN KEY (current_quote_id, _id) REFERENCES education_visa_quotes (_id, case_id);
CREATE TABLE education_visa_items (
  _id text PRIMARY KEY, case_id text NOT NULL REFERENCES education_visa_cases, position integer NOT NULL,
  label text NOT NULL, required boolean NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'uploaded', 'changes_requested', 'accepted')),
  storage_key text UNIQUE, media_type text CHECK (media_type IN ('application/pdf', 'image/jpeg', 'image/png')),
  size integer CHECK (size BETWEEN 1 AND 5242880), uploaded_at timestamptz, review_note text,
  UNIQUE (case_id, position),
  CHECK ((status = 'pending') = (storage_key IS NULL)),
  CHECK ((storage_key IS NOT NULL AND media_type IS NOT NULL AND size IS NOT NULL AND uploaded_at IS NOT NULL)
    OR (storage_key IS NULL AND media_type IS NULL AND size IS NULL AND uploaded_at IS NULL))
);
CREATE TABLE education_visa_events (
  sequence bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, case_id text NOT NULL REFERENCES education_visa_cases,
  actor_id text REFERENCES users, status text NOT NULL CHECK (status IN ('requested', 'quoted', 'active', 'submitted', 'decided', 'cancelled', 'refunded')),
  note text, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX education_visa_event_history_idx ON education_visa_events (case_id, sequence);

ALTER TABLE orders DROP CONSTRAINT orders_subject_check,
  ADD COLUMN education_visa_quote_id text UNIQUE,
  ADD FOREIGN KEY (education_visa_quote_id, user_id) REFERENCES education_visa_quotes (_id, user_id),
  ADD CONSTRAINT orders_subject_check CHECK (
    (kind = 'membership' AND enrollment_id IS NULL AND booking_id IS NULL AND internship_application_id IS NULL
      AND job_package_id IS NULL AND study_abroad_case_id IS NULL AND education_visa_quote_id IS NULL
      AND attempt_id IS NOT NULL AND quote_id IS NOT NULL AND category IS NOT NULL)
    OR (kind IN ('course', 'booking', 'internship', 'job_package', 'study_abroad', 'education_visa')
      AND (kind = 'course') = (enrollment_id IS NOT NULL) AND (kind = 'booking') = (booking_id IS NOT NULL)
      AND (kind = 'internship') = (internship_application_id IS NOT NULL) AND (kind = 'job_package') = (job_package_id IS NOT NULL)
      AND (kind = 'study_abroad') = (study_abroad_case_id IS NOT NULL) AND (kind = 'education_visa') = (education_visa_quote_id IS NOT NULL)
      AND attempt_id IS NULL AND quote_id IS NULL AND category IS NULL AND membership_ends_at IS NULL AND NOT open)
  );
`;
