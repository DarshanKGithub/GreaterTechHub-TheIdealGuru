export const languageCourseSchema = `
CREATE TABLE learning_language_courses (
  course_id text PRIMARY KEY REFERENCES learning_courses,
  option text NOT NULL CHECK (option IN (
    'general-english', 'home-english', 'daily-english', 'business-english', 'german', 'spanish', 'swedish'
  ))
);

CREATE TABLE learning_language_lessons (
  lesson_id text PRIMARY KEY,
  course_id text NOT NULL REFERENCES learning_language_courses,
  skill text NOT NULL CHECK (skill IN ('grammar', 'vocabulary', 'speaking')),
  prompt text,
  model_phrase text,
  CHECK ((skill = 'speaking' AND prompt IS NOT NULL AND model_phrase IS NOT NULL)
    OR (skill <> 'speaking' AND prompt IS NULL AND model_phrase IS NULL)),
  UNIQUE (lesson_id, course_id, skill),
  FOREIGN KEY (lesson_id, course_id) REFERENCES learning_lessons (_id, course_id)
);
CREATE INDEX learning_language_lessons_course_idx ON learning_language_lessons (course_id, skill);

CREATE TABLE learning_speaking_progress (
  enrollment_id text NOT NULL,
  lesson_id text NOT NULL,
  course_id text NOT NULL,
  skill text NOT NULL DEFAULT 'speaking' CHECK (skill = 'speaking'),
  completed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (enrollment_id, lesson_id),
  FOREIGN KEY (enrollment_id, course_id) REFERENCES learning_enrollments (_id, course_id),
  FOREIGN KEY (lesson_id, course_id, skill) REFERENCES learning_language_lessons (lesson_id, course_id, skill)
);

CREATE VIEW learning_language_required_quizzes AS
  SELECT a.course_id, a._id AS assessment_id
  FROM learning_assessments a JOIN learning_assessment_versions v ON v.assessment_id = a._id
  JOIN learning_courses c ON c._id = a.course_id
  JOIN learning_language_courses lc ON lc.course_id = c._id
  WHERE NOT a.archived AND v.status = 'published' AND (v.definition->>'required')::boolean
    AND (v.definition->>'kind' = 'quiz' OR (c.module = 'foreign-languages' AND v.definition->>'kind' = 'assessment'));
`;

export const maoriLanguageOptionSchema = `
ALTER TABLE learning_language_courses
  DROP CONSTRAINT learning_language_courses_option_check,
  ADD CONSTRAINT learning_language_courses_option_check CHECK (option IN (
    'general-english', 'home-english', 'daily-english', 'business-english', 'german', 'spanish', 'swedish', 'maori'
  ));
`;
