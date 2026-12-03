export const mfaSchema = `
ALTER TABLE mfa_challenges ADD COLUMN enrollment_secret text;

CREATE TABLE mfa_recovery_codes (
  user_id text NOT NULL REFERENCES users ON DELETE CASCADE,
  code_hash text NOT NULL,
  PRIMARY KEY (user_id, code_hash)
);

CREATE TABLE mfa_audit (
  _id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users,
  action text NOT NULL CHECK (action IN ('privileged.enrolled', 'recovery.used')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX mfa_audit_user_idx ON mfa_audit (user_id, created_at DESC);
`;

export const privilegedEnrollmentSchema = `
ALTER TABLE users ADD COLUMN IF NOT EXISTS privileged_mfa_enrollment boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS auth_sessions_user_expiry_idx ON auth_sessions (user_id, expires_at DESC);
`;
