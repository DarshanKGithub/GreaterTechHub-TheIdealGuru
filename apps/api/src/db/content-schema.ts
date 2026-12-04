export const contentSchema = `
CREATE TABLE homepage_announcements (
  _id text PRIMARY KEY,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
  revision integer NOT NULL DEFAULT 0,
  updated_by text REFERENCES users,
  updated_at timestamptz NOT NULL DEFAULT now(),
  live_title text,
  live_body text,
  published_at timestamptz,
  CHECK ((published_at IS NULL AND live_title IS NULL AND live_body IS NULL)
    OR (published_at IS NOT NULL AND live_title IS NOT NULL AND live_body IS NOT NULL))
);
CREATE INDEX homepage_announcements_live_idx ON homepage_announcements (published_at DESC, _id DESC)
  WHERE published_at IS NOT NULL;
`;

export const homepageEventsSchema = `
ALTER TABLE homepage_announcements
  ADD COLUMN event_details jsonb,
  ADD COLUMN live_event_details jsonb,
  ADD CONSTRAINT homepage_events_live_details_check CHECK (
    (published_at IS NOT NULL AND event_details IS NOT NULL) = (live_event_details IS NOT NULL)
  );
CREATE INDEX homepage_events_date_idx ON homepage_announcements ((live_event_details->>'date'), _id)
  WHERE live_event_details IS NOT NULL;
`;
