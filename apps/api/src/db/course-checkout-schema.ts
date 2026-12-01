export const courseCheckoutSchema = `
ALTER TABLE learning_enrollments
  DROP CONSTRAINT learning_enrollments_status_check,
  ADD CHECK (status IN ('requested', 'active', 'completed', 'cancelled', 'refunded')),
  ADD UNIQUE (_id, user_id);

ALTER TABLE orders
  ALTER COLUMN attempt_id DROP NOT NULL,
  ALTER COLUMN quote_id DROP NOT NULL,
  ALTER COLUMN category DROP NOT NULL,
  ADD COLUMN kind text NOT NULL DEFAULT 'membership',
  ADD COLUMN enrollment_id text UNIQUE,
  ADD FOREIGN KEY (enrollment_id, user_id) REFERENCES learning_enrollments (_id, user_id),
  ADD CHECK (
    (kind = 'membership' AND enrollment_id IS NULL AND attempt_id IS NOT NULL AND quote_id IS NOT NULL AND category IS NOT NULL)
    OR (kind = 'course' AND enrollment_id IS NOT NULL AND attempt_id IS NULL AND quote_id IS NULL AND category IS NULL
        AND membership_ends_at IS NULL AND NOT open)
  );
`;
