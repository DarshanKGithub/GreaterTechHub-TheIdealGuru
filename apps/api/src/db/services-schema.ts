export const servicesSchema = `
CREATE TABLE service_offerings (
  _id text PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('medical-counselling', 'events', 'yoga-and-meditation', 'healing-and-mental-health',
    'travel', 'hotels', 'bank-loans', 'hospitals', 'product-selling')),
  option text NOT NULL, title text NOT NULL, description text NOT NULL, base_paise integer NOT NULL CHECK (base_paise > 0),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  location text, partner text, partner_verified boolean NOT NULL DEFAULT false, partner_url text,
  starts_at timestamptz, capacity integer CHECK (capacity >= 0), sku text UNIQUE, duration_days integer CHECK (duration_days > 0)
);
CREATE INDEX service_offerings_catalog_idx ON service_offerings (kind, starts_at, _id) WHERE status = 'published';

CREATE TABLE service_offers (
  _id text PRIMARY KEY, code text NOT NULL UNIQUE, title text NOT NULL, description text NOT NULL, kind text NOT NULL,
  percent integer NOT NULL CHECK (percent BETWEEN 1 AND 90),
  expires_at timestamptz NOT NULL, max_uses integer NOT NULL CHECK (max_uses > 0),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived'))
);

CREATE TABLE service_requests (
  _id text PRIMARY KEY, user_id text NOT NULL REFERENCES users, offering_id text NOT NULL REFERENCES service_offerings,
  mode text NOT NULL CHECK (mode IN ('live', 'test')), quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 20),
  status text NOT NULL CHECK (status IN ('requested', 'quoted', 'held', 'active', 'completed', 'shipped',
    'return_requested', 'cancelled', 'refunded')),
  title text NOT NULL, base_paise integer NOT NULL CHECK (base_paise > 0), details jsonb NOT NULL,
  consent_at timestamptz, quote jsonb, promotion_id text REFERENCES service_offers,
  hold_until timestamptz, valid_until timestamptz, code text UNIQUE, tracking text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (_id, user_id)
);
CREATE UNIQUE INDEX service_requests_open_idx ON service_requests (user_id, offering_id, mode)
  WHERE status IN ('requested', 'quoted', 'held');
CREATE INDEX service_requests_user_idx ON service_requests (user_id, mode, created_at DESC);
CREATE INDEX service_requests_capacity_idx ON service_requests (offering_id, mode, status, hold_until);
CREATE INDEX service_requests_promotion_idx ON service_requests (promotion_id, mode);

CREATE TABLE service_sessions (
  _id text PRIMARY KEY, offering_id text NOT NULL REFERENCES service_offerings,
  starts_at timestamptz NOT NULL, location text NOT NULL, UNIQUE (offering_id, starts_at)
);
CREATE TABLE service_attendance (
  session_id text NOT NULL REFERENCES service_sessions, request_id text NOT NULL REFERENCES service_requests,
  recorded_by text NOT NULL REFERENCES users, recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (session_id, request_id)
);
CREATE TABLE service_redemptions (
  _id text PRIMARY KEY, request_id text NOT NULL REFERENCES service_requests, recorded_by text NOT NULL REFERENCES users,
  reference text NOT NULL, eligible_paise integer NOT NULL CHECK (eligible_paise > 0), discount_paise integer NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(), UNIQUE (request_id, reference)
);

ALTER TABLE orders DROP CONSTRAINT orders_subject_check,
  ADD COLUMN service_request_id text UNIQUE,
  ADD FOREIGN KEY (service_request_id, user_id) REFERENCES service_requests (_id, user_id),
  ADD CONSTRAINT orders_subject_check CHECK (
    (kind = 'membership' AND enrollment_id IS NULL AND booking_id IS NULL AND internship_application_id IS NULL
      AND job_package_id IS NULL AND study_abroad_case_id IS NULL AND education_visa_quote_id IS NULL AND service_request_id IS NULL
      AND attempt_id IS NOT NULL AND quote_id IS NOT NULL AND category IS NOT NULL)
    OR (kind IN ('course', 'booking', 'internship', 'job_package', 'study_abroad', 'education_visa', 'service')
      AND (kind = 'course') = (enrollment_id IS NOT NULL) AND (kind = 'booking') = (booking_id IS NOT NULL)
      AND (kind = 'internship') = (internship_application_id IS NOT NULL) AND (kind = 'job_package') = (job_package_id IS NOT NULL)
      AND (kind = 'study_abroad') = (study_abroad_case_id IS NOT NULL) AND (kind = 'education_visa') = (education_visa_quote_id IS NOT NULL)
      AND (kind = 'service') = (service_request_id IS NOT NULL)
      AND attempt_id IS NULL AND quote_id IS NULL AND category IS NULL AND membership_ends_at IS NULL AND NOT open)
  );
`;
