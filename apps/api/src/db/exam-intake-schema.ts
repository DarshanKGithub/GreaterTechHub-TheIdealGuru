export const examIntakeSchema = `
CREATE TABLE membership_exam_intake (
  category text PRIMARY KEY CHECK (category IN ('school', 'college')),
  accepting boolean NOT NULL DEFAULT true
);
INSERT INTO membership_exam_intake (category) VALUES ('school'), ('college');

CREATE TABLE membership_exam_intake_audit (
  _id text PRIMARY KEY,
  category text NOT NULL REFERENCES membership_exam_intake,
  accepting boolean NOT NULL,
  actor_id text NOT NULL REFERENCES users,
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX membership_exam_intake_audit_recent_idx ON membership_exam_intake_audit (changed_at DESC, _id DESC);
`;
