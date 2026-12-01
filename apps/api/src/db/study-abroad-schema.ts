export const studyAbroadSchema = `
CREATE TABLE study_abroad_offerings (
  _id text PRIMARY KEY, university text NOT NULL, country text NOT NULL, program text NOT NULL, description text NOT NULL,
  checklist jsonb NOT NULL CHECK (jsonb_typeof(checklist) = 'array' AND jsonb_array_length(checklist) BETWEEN 1 AND 16),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived'))
);
CREATE INDEX study_abroad_public_idx ON study_abroad_offerings (country, university, _id) WHERE status = 'published';

CREATE TABLE study_abroad_cases (
  _id text PRIMARY KEY, user_id text NOT NULL REFERENCES users, offering_id text NOT NULL REFERENCES study_abroad_offerings,
  manager_id text REFERENCES users, university text NOT NULL, country text NOT NULL, program text NOT NULL,
  mode text NOT NULL CHECK (mode IN ('test', 'live')),
  status text NOT NULL DEFAULT 'awaiting_payment' CHECK (status IN ('awaiting_payment', 'active', 'completed', 'cancelled', 'refunded')),
  milestone text NOT NULL DEFAULT 'preparing_documents' CHECK (milestone IN ('preparing_documents', 'ready_to_apply', 'submitted', 'decision_recorded', 'completed')),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (_id, user_id)
);
CREATE UNIQUE INDEX study_abroad_active_user_offering_idx ON study_abroad_cases (user_id, offering_id, mode)
  WHERE status NOT IN ('cancelled', 'refunded');
CREATE INDEX study_abroad_case_manager_idx ON study_abroad_cases (manager_id, mode, updated_at DESC) WHERE manager_id IS NOT NULL;
CREATE INDEX study_abroad_case_user_idx ON study_abroad_cases (user_id, updated_at DESC);

CREATE TABLE study_abroad_checklist (
  _id text PRIMARY KEY, case_id text NOT NULL REFERENCES study_abroad_cases, position integer NOT NULL,
  label text NOT NULL, required boolean NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'ready', 'changes_requested', 'accepted')),
  review_note text, UNIQUE (case_id, position)
);
CREATE TABLE study_abroad_events (
  sequence bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  case_id text NOT NULL REFERENCES study_abroad_cases, actor_id text REFERENCES users, event text NOT NULL CHECK (event IN (
    'requested', 'payment_confirmed', 'manager_assigned', 'ready_to_apply', 'submitted', 'decision_recorded', 'completed', 'cancelled', 'refunded'
  )), note text, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX study_abroad_event_history_idx ON study_abroad_events (case_id, sequence);

ALTER TABLE orders DROP CONSTRAINT orders_subject_check,
  ADD COLUMN study_abroad_case_id text UNIQUE,
  ADD FOREIGN KEY (study_abroad_case_id, user_id) REFERENCES study_abroad_cases (_id, user_id),
  ADD CONSTRAINT orders_subject_check CHECK (
    (kind = 'membership' AND enrollment_id IS NULL AND booking_id IS NULL AND internship_application_id IS NULL
      AND job_package_id IS NULL AND study_abroad_case_id IS NULL AND attempt_id IS NOT NULL
      AND quote_id IS NOT NULL AND category IS NOT NULL)
    OR (kind IN ('course', 'booking', 'internship', 'job_package', 'study_abroad') AND (kind = 'course') = (enrollment_id IS NOT NULL)
      AND (kind = 'booking') = (booking_id IS NOT NULL) AND (kind = 'internship') = (internship_application_id IS NOT NULL)
      AND (kind = 'job_package') = (job_package_id IS NOT NULL) AND (kind = 'study_abroad') = (study_abroad_case_id IS NOT NULL)
      AND attempt_id IS NULL AND quote_id IS NULL AND category IS NULL AND membership_ends_at IS NULL AND NOT open)
  );
`;
