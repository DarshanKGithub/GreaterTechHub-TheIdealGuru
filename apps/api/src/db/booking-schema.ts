export const bookingSchema = `
CREATE TABLE counsellors (
  _id text PRIMARY KEY, name text NOT NULL, credentials text NOT NULL,
  verified_at timestamptz, verified_by text REFERENCES users
);
CREATE TABLE counselling_offerings (
  _id text PRIMARY KEY, counsellor_id text NOT NULL REFERENCES counsellors,
  option text NOT NULL CHECK (option IN ('career-group', 'career-personal', 'parents-group', 'parents-personal', 'face-to-face')),
  title text NOT NULL, description text NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived'))
);
CREATE TABLE counselling_slots (
  _id text PRIMARY KEY, offering_id text NOT NULL REFERENCES counselling_offerings,
  starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL,
  capacity integer NOT NULL CHECK (capacity BETWEEN 1 AND 100),
  appointment_details text NOT NULL, CHECK (ends_at > starts_at)
);
CREATE INDEX counselling_slots_offering_idx ON counselling_slots (offering_id, starts_at);

CREATE TABLE bookings (
  _id text PRIMARY KEY, user_id text NOT NULL REFERENCES users,
  slot_id text NOT NULL REFERENCES counselling_slots,
  status text NOT NULL DEFAULT 'held' CHECK (status IN ('held', 'confirmed', 'cancelled', 'expired', 'completed')),
  expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (_id, user_id)
);
CREATE INDEX bookings_slot_status_idx ON bookings (slot_id, status, expires_at);
CREATE INDEX bookings_user_idx ON bookings (user_id, created_at DESC);
CREATE UNIQUE INDEX bookings_active_user_slot_idx ON bookings (user_id, slot_id) WHERE status IN ('held', 'confirmed');

DO $$
DECLARE kind_constraint text;
BEGIN
  SELECT conname INTO STRICT kind_constraint FROM pg_constraint
  WHERE conrelid = 'orders'::regclass AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%enrollment_id IS NULL%';
  EXECUTE format('ALTER TABLE orders DROP CONSTRAINT %I', kind_constraint);
END $$;

ALTER TABLE orders
  ADD COLUMN booking_id text UNIQUE,
  ADD FOREIGN KEY (booking_id, user_id) REFERENCES bookings (_id, user_id),
  ADD CONSTRAINT orders_subject_check CHECK (
    (kind = 'membership' AND enrollment_id IS NULL AND booking_id IS NULL
      AND attempt_id IS NOT NULL AND quote_id IS NOT NULL AND category IS NOT NULL)
    OR (kind IN ('course', 'booking') AND (kind = 'course') = (enrollment_id IS NOT NULL)
      AND (kind = 'booking') = (booking_id IS NOT NULL)
      AND attempt_id IS NULL AND quote_id IS NULL AND category IS NULL AND membership_ends_at IS NULL AND NOT open)
  );
`;
