export const academicProgramSchema = `
CREATE TABLE learning_academic_programs (
  course_id text PRIMARY KEY REFERENCES learning_courses,
  starts_on date NOT NULL,
  ends_on date NOT NULL CHECK (ends_on > starts_on),
  exam_opens_at timestamptz NOT NULL,
  exam_closes_at timestamptz NOT NULL CHECK (exam_closes_at > exam_opens_at),
  results_at timestamptz NOT NULL CHECK (results_at >= exam_closes_at),
  internship_starts_on date NOT NULL,
  internship_ends_on date NOT NULL CHECK (internship_ends_on > internship_starts_on),
  previous_session_id text REFERENCES learning_academic_programs,
  assessment_id text,
  version integer,
  CHECK ((assessment_id IS NULL) = (version IS NULL)),
  FOREIGN KEY (assessment_id, course_id) REFERENCES learning_assessments (_id, course_id),
  FOREIGN KEY (assessment_id, version) REFERENCES learning_assessment_versions
);

CREATE TABLE learning_program_subjects (
  _id text PRIMARY KEY,
  course_id text NOT NULL REFERENCES learning_academic_programs,
  sequence integer NOT NULL CHECK (sequence BETWEEN 1 AND 4),
  title text NOT NULL,
  UNIQUE (course_id, sequence),
  UNIQUE (_id, course_id)
);

CREATE TABLE learning_program_lectures (
  lesson_id text PRIMARY KEY,
  course_id text NOT NULL,
  subject_id text NOT NULL,
  FOREIGN KEY (lesson_id, course_id) REFERENCES learning_lessons (_id, course_id),
  FOREIGN KEY (subject_id, course_id) REFERENCES learning_program_subjects (_id, course_id)
);

CREATE TABLE learning_program_internships (
  enrollment_id text PRIMARY KEY,
  course_id text NOT NULL REFERENCES learning_academic_programs,
  organization text NOT NULL,
  role text NOT NULL,
  status text NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'submitted', 'completed')),
  summary text,
  review_note text,
  FOREIGN KEY (enrollment_id, course_id) REFERENCES learning_enrollments (_id, course_id)
);
CREATE INDEX learning_program_internships_course_idx ON learning_program_internships (course_id);

CREATE VIEW learning_passed_program_exams AS
  SELECT t.enrollment_id, t.course_id FROM learning_assessment_attempts t
  JOIN learning_academic_programs p ON p.course_id = t.course_id AND p.assessment_id = t.assessment_id AND p.version = t.version
  WHERE t.status = 'graded' AND (t.result->>'passed')::boolean AND p.results_at <= clock_timestamp();
`;
