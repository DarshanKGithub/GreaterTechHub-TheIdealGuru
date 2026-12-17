export const studentRegistrationsSchema = `
CREATE TABLE student_registrations (
  _id text PRIMARY KEY,
  registration_no bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  program_name text NOT NULL CHECK (length(program_name) BETWEEN 2 AND 160),
  student_name text NOT NULL CHECK (length(student_name) BETWEEN 2 AND 160),
  class_course text NOT NULL CHECK (length(class_course) BETWEEN 1 AND 120),
  institution text NOT NULL CHECK (length(institution) BETWEEN 2 AND 200),
  phone text NOT NULL CHECK (length(phone) BETWEEN 7 AND 24),
  email text,
  guardian_name text,
  guardian_phone text,
  city text,
  consent boolean NOT NULL CHECK (consent),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX student_registrations_created_idx ON student_registrations (created_at DESC, registration_no DESC);
`;
