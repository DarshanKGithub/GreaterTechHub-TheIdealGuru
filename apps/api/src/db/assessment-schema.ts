export const assessmentSchema = `
CREATE TABLE learning_assessments (
  _id text PRIMARY KEY,
  course_id text NOT NULL REFERENCES learning_courses,
  archived boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (_id, course_id)
);
CREATE INDEX learning_assessments_course_idx ON learning_assessments (course_id);

CREATE TABLE learning_assessment_versions (
  assessment_id text NOT NULL REFERENCES learning_assessments,
  version integer NOT NULL CHECK (version > 0),
  status text NOT NULL CHECK (status IN ('draft', 'published', 'retired')),
  revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
  definition jsonb NOT NULL,
  PRIMARY KEY (assessment_id, version)
);
CREATE UNIQUE INDEX learning_assessment_current_idx ON learning_assessment_versions (assessment_id, status)
  WHERE status IN ('draft', 'published');

CREATE TABLE learning_assessment_attempts (
  _id text PRIMARY KEY,
  assessment_id text NOT NULL,
  version integer NOT NULL,
  course_id text NOT NULL,
  enrollment_id text NOT NULL,
  number integer NOT NULL CHECK (number > 0),
  status text NOT NULL DEFAULT 'started' CHECK (status IN ('started', 'graded', 'expired')),
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz,
  answers jsonb NOT NULL DEFAULT '[]',
  revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
  result jsonb,
  CHECK ((status = 'graded') = (result IS NOT NULL)),
  FOREIGN KEY (assessment_id, version) REFERENCES learning_assessment_versions,
  FOREIGN KEY (assessment_id, course_id) REFERENCES learning_assessments (_id, course_id),
  FOREIGN KEY (enrollment_id, course_id) REFERENCES learning_enrollments (_id, course_id),
  UNIQUE (enrollment_id, assessment_id, version, number)
);
CREATE UNIQUE INDEX learning_assessment_attempt_open_idx ON learning_assessment_attempts (enrollment_id, assessment_id)
  WHERE status = 'started';

CREATE VIEW learning_required_assessments AS
  SELECT a.course_id, a._id AS assessment_id
  FROM learning_assessments a JOIN learning_assessment_versions v ON v.assessment_id = a._id
  WHERE NOT a.archived AND v.status = 'published' AND (v.definition->>'required')::boolean;

CREATE VIEW learning_passed_assessments AS
  SELECT DISTINCT enrollment_id, assessment_id FROM learning_assessment_attempts
  WHERE status = 'graded' AND (result->>'passed')::boolean;
`;
