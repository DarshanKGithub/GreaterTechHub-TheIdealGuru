export const talentHuntSchema = `
CREATE TABLE learning_talent_hunts (
  course_id text PRIMARY KEY REFERENCES learning_courses,
  tier text NOT NULL CHECK (tier IN ('school', 'district', 'state', 'national')),
  minimum_grade integer NOT NULL CHECK (minimum_grade BETWEEN 1 AND 12),
  maximum_grade integer NOT NULL CHECK (maximum_grade BETWEEN minimum_grade AND 12),
  location text,
  opens_at timestamptz NOT NULL,
  closes_at timestamptz NOT NULL CHECK (closes_at > opens_at),
  assessment_id text,
  version integer,
  CHECK ((tier = 'national') = (location IS NULL)),
  CHECK ((assessment_id IS NULL) = (version IS NULL)),
  FOREIGN KEY (assessment_id, course_id) REFERENCES learning_assessments (_id, course_id),
  FOREIGN KEY (assessment_id, version) REFERENCES learning_assessment_versions
);
CREATE TABLE learning_talent_entries (
  enrollment_id text PRIMARY KEY,
  course_id text NOT NULL REFERENCES learning_talent_hunts,
  grade integer NOT NULL CHECK (grade BETWEEN 1 AND 12),
  entry_code text NOT NULL UNIQUE DEFAULT left(replace(gen_random_uuid()::text, '-', ''), 16),
  FOREIGN KEY (enrollment_id, course_id) REFERENCES learning_enrollments (_id, course_id)
);
`;

export const talentAcademicCategoriesSchema = `
ALTER TABLE learning_talent_hunts
  ALTER COLUMN minimum_grade DROP NOT NULL,
  ALTER COLUMN maximum_grade DROP NOT NULL,
  ADD CHECK ((minimum_grade IS NULL) = (maximum_grade IS NULL));

ALTER TABLE learning_talent_entries ADD COLUMN academic_category text;
UPDATE learning_talent_entries SET academic_category = 'grade-' || grade;
ALTER TABLE learning_talent_entries
  ALTER COLUMN academic_category SET NOT NULL,
  ADD CHECK (academic_category IN (
    'grade-1', 'grade-2', 'grade-3', 'grade-4', 'grade-5', 'grade-6', 'grade-7',
    'grade-8', 'grade-9', 'grade-10', 'grade-11', 'grade-12',
    'undergraduate-1', 'undergraduate-2', 'undergraduate-3', 'undergraduate-4',
    'postgraduate-1', 'postgraduate-2'
  )),
  DROP COLUMN grade;
`;
