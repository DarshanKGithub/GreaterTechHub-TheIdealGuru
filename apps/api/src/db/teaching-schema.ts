export const teachingSchema = `
CREATE TABLE teaching_classes (
  _id text PRIMARY KEY,
  title text NOT NULL,
  teacher_id text NOT NULL REFERENCES users,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX teaching_classes_teacher_idx ON teaching_classes (teacher_id);

CREATE TABLE teaching_roster (
  class_id text NOT NULL REFERENCES teaching_classes,
  student_id text NOT NULL REFERENCES users,
  active boolean NOT NULL DEFAULT true,
  PRIMARY KEY (class_id, student_id)
);
CREATE INDEX teaching_roster_student_idx ON teaching_roster (student_id, class_id) WHERE active;

CREATE TABLE teaching_lessons (
  _id text PRIMARY KEY,
  class_id text NOT NULL REFERENCES teaching_classes,
  title text NOT NULL,
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX teaching_lessons_class_idx ON teaching_lessons (class_id, created_at, _id);

CREATE TABLE teaching_assessments (
  _id text PRIMARY KEY,
  class_id text NOT NULL REFERENCES teaching_classes,
  title text NOT NULL,
  instructions text NOT NULL,
  max_points integer NOT NULL CHECK (max_points BETWEEN 1 AND 1000),
  due_on date,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (_id, class_id)
);
CREATE INDEX teaching_assessments_class_idx ON teaching_assessments (class_id, created_at, _id);

CREATE TABLE teaching_marks (
  assessment_id text NOT NULL,
  class_id text NOT NULL,
  student_id text NOT NULL,
  points integer NOT NULL CHECK (points BETWEEN 0 AND 1000),
  PRIMARY KEY (assessment_id, student_id),
  FOREIGN KEY (assessment_id, class_id) REFERENCES teaching_assessments (_id, class_id),
  FOREIGN KEY (class_id, student_id) REFERENCES teaching_roster (class_id, student_id)
);

CREATE TABLE teaching_attendance (
  class_id text NOT NULL,
  student_id text NOT NULL,
  day date NOT NULL,
  status text NOT NULL CHECK (status IN ('present', 'absent', 'excused')),
  PRIMARY KEY (class_id, student_id, day),
  FOREIGN KEY (class_id, student_id) REFERENCES teaching_roster (class_id, student_id)
);
`;
