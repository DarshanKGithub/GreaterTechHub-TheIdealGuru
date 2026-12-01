export const coachingSchema = `
CREATE TABLE learning_coaching_courses (
  course_id text PRIMARY KEY REFERENCES learning_courses,
  category text NOT NULL CHECK (category IN ('upsc', 'ssc', 'state-psc', 'clat', 'iit-jee', 'neet', 'net-jrf', 'si', 'constable'))
);
CREATE INDEX learning_coaching_category_idx ON learning_coaching_courses (category);

CREATE VIEW learning_coaching_mock_tests AS
  SELECT a.course_id, a._id AS assessment_id, (v.definition->>'required')::boolean AS required
  FROM learning_assessments a JOIN learning_assessment_versions v ON v.assessment_id = a._id
  WHERE NOT a.archived AND v.status = 'published'
    AND v.definition->>'kind' = 'mock_test' AND (v.definition->>'durationMinutes')::int > 0;
`;
