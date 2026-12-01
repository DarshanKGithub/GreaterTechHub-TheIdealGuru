export const certificateSchema = `
CREATE TABLE learning_certificates (
  enrollment_id text PRIMARY KEY REFERENCES learning_enrollments,
  verification_code text UNIQUE NOT NULL DEFAULT replace(gen_random_uuid()::text, '-', '')
    CHECK (verification_code ~ '^[0-9a-f]{32}$'),
  recipient_name text NOT NULL,
  course_title text NOT NULL,
  payment_mode text CHECK (payment_mode IN ('test', 'live')),
  issued_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

INSERT INTO learning_certificates (enrollment_id, recipient_name, course_title, payment_mode)
SELECT e._id, COALESCE(NULLIF(btrim(u.name), ''), 'Course participant'), c.title, o.mode
FROM learning_enrollments e
JOIN users u ON u._id = e.user_id
JOIN learning_courses c ON c._id = e.course_id
LEFT JOIN orders o ON o.enrollment_id = e._id
WHERE e.status = 'completed' AND (e.price_paise = 0 OR o.receipt IS NOT NULL);
`;
