export const jobApplicationsSchema = `
CREATE TABLE job_packages (
  _id text PRIMARY KEY, option text NOT NULL CHECK (option IN ('10-companies', '20-companies', '50-companies', 'unlimited')),
  title text NOT NULL, description text NOT NULL,
  validity_days integer CHECK (validity_days BETWEEN 1 AND 3650),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  CHECK ((option = 'unlimited' AND validity_days IS NOT NULL) OR (option <> 'unlimited' AND validity_days IS NULL))
);
CREATE UNIQUE INDEX job_package_published_option_idx ON job_packages (option) WHERE status = 'published';

ALTER TABLE orders DROP CONSTRAINT orders_subject_check,
  ADD COLUMN job_package_id text REFERENCES job_packages,
  ADD UNIQUE (_id, user_id),
  ADD CONSTRAINT orders_subject_check CHECK (
    (kind = 'membership' AND enrollment_id IS NULL AND booking_id IS NULL AND internship_application_id IS NULL AND job_package_id IS NULL
      AND attempt_id IS NOT NULL AND quote_id IS NOT NULL AND category IS NOT NULL)
    OR (kind IN ('course', 'booking', 'internship', 'job_package') AND (kind = 'course') = (enrollment_id IS NOT NULL)
      AND (kind = 'booking') = (booking_id IS NOT NULL) AND (kind = 'internship') = (internship_application_id IS NOT NULL)
      AND (kind = 'job_package') = (job_package_id IS NOT NULL)
      AND attempt_id IS NULL AND quote_id IS NULL AND category IS NULL AND membership_ends_at IS NULL AND NOT open)
  );
CREATE UNIQUE INDEX job_package_pending_order_idx ON orders (job_package_id, user_id, mode)
  WHERE kind = 'job_package' AND status = 'pending';

CREATE TABLE job_applications (
  _id text PRIMARY KEY, order_id text NOT NULL, user_id text NOT NULL,
  FOREIGN KEY (order_id, user_id) REFERENCES orders (_id, user_id),
  company text NOT NULL, company_key text NOT NULL, role text NOT NULL, role_key text NOT NULL,
  resume_title text NOT NULL, resume_revision integer NOT NULL CHECK (resume_revision >= 0), resume_snapshot jsonb,
  consent_version text NOT NULL, consented_at timestamptz NOT NULL DEFAULT now(), consent_revoked_at timestamptz,
  status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'reviewing', 'sent', 'accepted', 'rejected', 'withdrawn')),
  sent_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((consent_revoked_at IS NULL) = (resume_snapshot IS NOT NULL)),
  CHECK (status NOT IN ('sent', 'accepted') OR sent_at IS NOT NULL)
);
CREATE UNIQUE INDEX job_application_company_credit_idx ON job_applications (order_id, company_key)
  WHERE status NOT IN ('rejected', 'withdrawn') OR sent_at IS NOT NULL;
CREATE UNIQUE INDEX job_application_active_role_idx ON job_applications (user_id, company_key, role_key)
  WHERE status IN ('submitted', 'reviewing', 'sent', 'accepted');
CREATE INDEX job_applications_owner_idx ON job_applications (user_id, updated_at DESC);

CREATE TABLE job_application_events (
  sequence bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  application_id text NOT NULL REFERENCES job_applications,
  actor_id text REFERENCES users, status text NOT NULL CHECK (status IN ('submitted', 'reviewing', 'sent', 'accepted', 'rejected', 'withdrawn')),
  note text, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX job_application_history_idx ON job_application_events (application_id, sequence);
`;
