export const jobInformationSchema = `
CREATE TABLE job_vacancies (
  _id text PRIMARY KEY, title text NOT NULL, organization text NOT NULL,
  sector text NOT NULL CHECK (sector IN ('government', 'private')),
  employment_type text NOT NULL CHECK (employment_type IN ('full-time', 'part-time', 'contract', 'temporary')),
  location text NOT NULL, description text NOT NULL, eligibility text NOT NULL,
  deadline timestamptz NOT NULL, source_url text NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(), updated_by text NOT NULL REFERENCES users
);
CREATE INDEX job_vacancies_deadline_idx ON job_vacancies (deadline, _id);
CREATE INDEX job_vacancies_public_sector_deadline_idx ON job_vacancies (sector, deadline, _id) WHERE status = 'published';

CREATE TABLE saved_job_vacancies (
  user_id text NOT NULL REFERENCES users ON DELETE CASCADE,
  vacancy_id text NOT NULL REFERENCES job_vacancies,
  saved_title text NOT NULL, saved_organization text NOT NULL, saved_deadline timestamptz NOT NULL,
  saved_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, vacancy_id)
);
CREATE INDEX saved_job_vacancies_history_idx ON saved_job_vacancies (user_id, saved_at DESC, vacancy_id);
`;
