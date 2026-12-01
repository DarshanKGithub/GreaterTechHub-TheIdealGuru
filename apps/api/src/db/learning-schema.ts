export const learningSchema = `
CREATE TABLE learning_courses (
  _id text PRIMARY KEY,
  module text NOT NULL CHECK (module IN (
    'english-language', 'schooling', 'college-programs', 'competitive-coaching',
    'certified-courses', 'talent-hunt', 'foreign-languages'
  )),
  title text NOT NULL,
  description text NOT NULL,
  price_paise integer CHECK (price_paise BETWEEN 0 AND 100000000),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX learning_courses_catalog_idx ON learning_courses (module, created_at DESC, _id DESC)
  WHERE status = 'published';

CREATE TABLE learning_lessons (
  _id text PRIMARY KEY,
  course_id text NOT NULL REFERENCES learning_courses,
  sequence integer NOT NULL CHECK (sequence > 0),
  title text NOT NULL,
  content text NOT NULL,
  UNIQUE (course_id, sequence),
  UNIQUE (_id, course_id)
);

CREATE TABLE learning_enrollments (
  _id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users,
  course_id text NOT NULL REFERENCES learning_courses,
  price_paise integer CHECK (price_paise BETWEEN 0 AND 100000000),
  status text NOT NULL CHECK (status IN ('requested', 'active', 'completed', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, course_id),
  UNIQUE (_id, course_id)
);

CREATE TABLE learning_progress (
  enrollment_id text NOT NULL,
  lesson_id text NOT NULL,
  course_id text NOT NULL,
  completed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (enrollment_id, lesson_id),
  FOREIGN KEY (enrollment_id, course_id) REFERENCES learning_enrollments (_id, course_id),
  FOREIGN KEY (lesson_id, course_id) REFERENCES learning_lessons (_id, course_id)
);
`;
