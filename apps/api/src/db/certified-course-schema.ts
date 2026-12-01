export const certifiedCourseSchema = `
UPDATE learning_courses SET price_paise = 300000 WHERE module = 'certified-courses';
ALTER TABLE learning_courses ADD CONSTRAINT certified_course_fee
  CHECK (module <> 'certified-courses' OR (price_paise IS NOT NULL AND price_paise = 300000));

ALTER TABLE learning_enrollments ADD COLUMN requires_certification_assessment boolean NOT NULL DEFAULT false;
ALTER TABLE learning_enrollments ADD CONSTRAINT certified_enrollment_fee
  CHECK (NOT requires_certification_assessment OR (price_paise IS NOT NULL AND price_paise = 300000));
`;
