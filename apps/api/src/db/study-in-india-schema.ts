export const studyInIndiaSchema = `
ALTER TABLE study_abroad_offerings
  ADD COLUMN service text NOT NULL DEFAULT 'study-abroad',
  ADD COLUMN admission jsonb,
  ADD COLUMN deadline timestamptz,
  ADD CHECK (
    (service = 'study-abroad' AND admission IS NULL AND deadline IS NULL) OR
    (service = 'study-in-india' AND country = 'India' AND admission IS NOT NULL AND deadline IS NOT NULL)
  );
CREATE INDEX study_india_public_idx ON study_abroad_offerings (deadline, university, _id)
  WHERE service = 'study-in-india' AND status = 'published';
ALTER TABLE study_abroad_cases ADD COLUMN admission jsonb;
`;
