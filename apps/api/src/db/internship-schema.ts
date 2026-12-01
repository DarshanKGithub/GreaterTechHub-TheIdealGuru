export const internshipSchema = `
CREATE TABLE internship_listings (
  _id text PRIMARY KEY, title text NOT NULL, organization text NOT NULL, description text NOT NULL, eligibility text NOT NULL,
  deadline timestamptz NOT NULL, option text NOT NULL CHECK (option IN (
    'institute-45-days', 'institute-60-days', 'company-45-days', 'company-60-days', 'company-6-months'
  )),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  verified_at timestamptz, verified_by text REFERENCES users
);
CREATE INDEX internship_listings_catalog_idx ON internship_listings (deadline, _id) WHERE status = 'published';

CREATE TABLE internship_applications (
  _id text PRIMARY KEY, listing_id text NOT NULL REFERENCES internship_listings, user_id text NOT NULL REFERENCES users,
  statement text NOT NULL,
  status text NOT NULL DEFAULT 'submitted' CHECK (status IN (
    'submitted', 'approved', 'rejected', 'active', 'completed', 'withdrawn', 'refunded'
  )),
  placement jsonb, starts_on date, ends_on date,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (listing_id, user_id), UNIQUE (_id, user_id),
  CHECK ((placement IS NULL AND starts_on IS NULL AND ends_on IS NULL) OR
    (placement IS NOT NULL AND starts_on IS NOT NULL AND ends_on IS NOT NULL AND ends_on >= starts_on))
);
CREATE INDEX internship_applications_user_idx ON internship_applications (user_id, created_at DESC);

CREATE TABLE internship_attendance (
  application_id text NOT NULL REFERENCES internship_applications, day date NOT NULL,
  status text NOT NULL CHECK (status IN ('present', 'absent', 'excused')), recorded_by text NOT NULL REFERENCES users,
  PRIMARY KEY (application_id, day)
);
CREATE TABLE internship_assignments (
  _id text PRIMARY KEY, application_id text NOT NULL REFERENCES internship_applications,
  title text NOT NULL, instructions text NOT NULL, submission text, reviewed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(), CHECK (NOT reviewed OR submission IS NOT NULL)
);
CREATE INDEX internship_assignments_application_idx ON internship_assignments (application_id, created_at, _id);

ALTER TABLE orders DROP CONSTRAINT orders_subject_check,
  ADD COLUMN internship_application_id text UNIQUE,
  ADD FOREIGN KEY (internship_application_id, user_id) REFERENCES internship_applications (_id, user_id),
  ADD CONSTRAINT orders_subject_check CHECK (
    (kind = 'membership' AND enrollment_id IS NULL AND booking_id IS NULL AND internship_application_id IS NULL
      AND attempt_id IS NOT NULL AND quote_id IS NOT NULL AND category IS NOT NULL)
    OR (kind IN ('course', 'booking', 'internship') AND (kind = 'course') = (enrollment_id IS NOT NULL)
      AND (kind = 'booking') = (booking_id IS NOT NULL) AND (kind = 'internship') = (internship_application_id IS NOT NULL)
      AND attempt_id IS NULL AND quote_id IS NULL AND category IS NULL AND membership_ends_at IS NULL AND NOT open)
  );
`;
