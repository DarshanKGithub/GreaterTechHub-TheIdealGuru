export const initialSchema = `
CREATE TABLE users (
  _id text PRIMARY KEY, email text NOT NULL UNIQUE, name text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active')),
  roles text[] NOT NULL DEFAULT ARRAY['student']::text[],
  password_hash text, auth_version integer NOT NULL DEFAULT 0,
  verification_hash text UNIQUE, verification_expires_at timestamptz,
  reset_hash text UNIQUE, reset_expires_at timestamptz,
  mfa_secret text, mfa_last_counter integer, pending_mfa_secret text, pending_mfa_expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX users_created_at_idx ON users (created_at);

CREATE TABLE auth_sessions (
  _id text PRIMARY KEY, user_id text NOT NULL REFERENCES users ON DELETE CASCADE,
  auth_version integer NOT NULL, refresh_hash text NOT NULL, previous_refresh_hash text,
  rotated_at timestamptz, expires_at timestamptz NOT NULL
);
CREATE TABLE mfa_challenges (
  _id text PRIMARY KEY, user_id text NOT NULL REFERENCES users ON DELETE CASCADE,
  auth_version integer NOT NULL, expires_at timestamptz NOT NULL
);
CREATE TABLE auth_rate_limits (
  _id text PRIMARY KEY, count integer NOT NULL, expires_at timestamptz NOT NULL
);
CREATE INDEX auth_sessions_expiry_idx ON auth_sessions (expires_at);
CREATE INDEX mfa_challenges_expiry_idx ON mfa_challenges (expires_at);
CREATE INDEX auth_rate_limits_expiry_idx ON auth_rate_limits (expires_at);

CREATE TABLE role_audit (
  _id text PRIMARY KEY, actor_id text REFERENCES users, target_id text NOT NULL REFERENCES users,
  action text NOT NULL, before text[] NOT NULL, after text[] NOT NULL, timestamp timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX role_audit_timestamp_idx ON role_audit (timestamp DESC);

CREATE TABLE exam_versions (
  _id text PRIMARY KEY, fingerprint text NOT NULL, definition jsonb NOT NULL
);
CREATE TABLE exam_attempts (
  _id text PRIMARY KEY, user_id text NOT NULL REFERENCES users, exam_id text NOT NULL REFERENCES exam_versions,
  exam jsonb NOT NULL, status text NOT NULL CHECK (status IN ('started', 'graded', 'expired')),
  started_at timestamptz NOT NULL, expires_at timestamptz NOT NULL,
  revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0), answers jsonb NOT NULL DEFAULT '[]',
  pricing jsonb NOT NULL, result jsonb, UNIQUE (user_id, exam_id)
);
CREATE INDEX exam_attempts_started_idx ON exam_attempts (user_id, started_at DESC);

CREATE TABLE quotes (
  _id text PRIMARY KEY, user_id text NOT NULL REFERENCES users, attempt_id text NOT NULL REFERENCES exam_attempts,
  mode text NOT NULL CHECK (mode IN ('test', 'live')), pricing jsonb NOT NULL, expires_at timestamptz NOT NULL,
  UNIQUE (user_id, attempt_id, mode)
);
CREATE TABLE orders (
  _id text PRIMARY KEY, user_id text NOT NULL REFERENCES users, attempt_id text NOT NULL REFERENCES exam_attempts,
  quote_id text NOT NULL REFERENCES quotes, mode text NOT NULL CHECK (mode IN ('test', 'live')),
  category text NOT NULL CHECK (category IN ('school', 'college')), pricing jsonb NOT NULL,
  status text NOT NULL CHECK (status IN ('pending', 'fulfilled', 'refund_pending', 'partially_refunded', 'refunded')),
  payment_status text NOT NULL CHECK (payment_status IN ('awaiting', 'failed', 'verifying', 'captured')),
  verifying_payment_id text, open boolean NOT NULL, gateway_order_id text UNIQUE,
  receipt jsonb, paid_at timestamptz, membership_ends_at timestamptz, refund_request jsonb,
  refunded_paise bigint NOT NULL DEFAULT 0 CHECK (refunded_paise >= 0), dispute_status text,
  dispute_id text, dispute_updated_at bigint,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, attempt_id, mode)
);
CREATE UNIQUE INDEX orders_open_plan_idx ON orders (user_id, category, mode) WHERE open;
CREATE INDEX orders_user_created_idx ON orders (user_id, created_at DESC);
CREATE INDEX orders_mode_created_idx ON orders (mode, created_at DESC);
CREATE INDEX orders_mode_paid_idx ON orders (mode, paid_at);
CREATE INDEX orders_attempt_mode_idx ON orders (attempt_id, mode);

CREATE TABLE memberships (
  _id text PRIMARY KEY, user_id text NOT NULL REFERENCES users, order_id text NOT NULL UNIQUE REFERENCES orders,
  mode text NOT NULL CHECK (mode IN ('test', 'live')), pricing jsonb NOT NULL,
  starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL,
  status text NOT NULL CHECK (status IN ('active', 'cancelled')), CHECK (ends_at > starts_at)
);
CREATE INDEX memberships_user_start_idx ON memberships (user_id, starts_at DESC);
CREATE INDEX memberships_mode_active_idx ON memberships (mode, status, ends_at);

CREATE TABLE payments (
  _id text PRIMARY KEY, order_id text NOT NULL REFERENCES orders,
  status text NOT NULL, amount_paise bigint NOT NULL CHECK (amount_paise >= 0),
  currency text NOT NULL, refunded_paise bigint NOT NULL CHECK (refunded_paise >= 0 AND refunded_paise <= amount_paise)
);
CREATE TABLE webhook_events (
  _id text PRIMARY KEY, kind text NOT NULL, disposition text NOT NULL CHECK (disposition IN ('applied', 'ignored', 'mismatch')),
  received_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE refunds (
  _id text PRIMARY KEY, payment_id text NOT NULL, order_id text NOT NULL REFERENCES orders,
  amount_paise bigint NOT NULL CHECK (amount_paise > 0), status text NOT NULL
);
CREATE INDEX refunds_order_idx ON refunds (order_id);

CREATE TABLE resumes (
  _id text PRIMARY KEY, user_id text NOT NULL REFERENCES users, revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
  title text NOT NULL, template text NOT NULL CHECK (template IN ('classic', 'modern')), sections jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX resumes_user_updated_idx ON resumes (user_id, updated_at DESC, _id DESC);
`;

export const registrationDetailsSchema = `
ALTER TABLE users
  ADD COLUMN father_name text,
  ADD COLUMN mother_name text,
  ADD COLUMN mobile text,
  ADD COLUMN address text,
  ADD COLUMN school_name text,
  ADD COLUMN alternate_mobile text,
  ADD COLUMN date_of_birth date;
`;
