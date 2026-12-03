export const sessionScheduleSchema = `
CREATE TABLE teaching_sessions (
  _id text PRIMARY KEY,
  class_id text NOT NULL REFERENCES teaching_classes,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 140),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL CHECK (ends_at > starts_at),
  meeting_url text NOT NULL CHECK (char_length(meeting_url) <= 2048),
  revision integer NOT NULL DEFAULT 0,
  cancelled_at timestamptz
);
CREATE INDEX teaching_sessions_class_start_idx ON teaching_sessions (class_id, starts_at, _id);
`;
