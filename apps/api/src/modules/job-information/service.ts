import type { JobEmploymentType, JobListingStatus, JobSector, JobVacancy, JobVacancyDraft, SavedJobVacancy } from "@tig/contracts";
import type { Sql } from "postgres";
import { z } from "zod";
import { db, newId } from "../../db/database.js";
import { HttpError } from "../../http-error.js";

export const vacancyId = z.string().regex(/^[a-f0-9]{24}$/);
const cursorShape = z.strictObject({ at: z.iso.datetime(), id: vacancyId });
type Cursor = z.infer<typeof cursorShape>;
const pageSize = 24;
const missing = () => new HttpError(404, "JOB_VACANCY_NOT_FOUND", "Job listing not found.");

function readCursor(value?: string): Cursor | undefined {
  if (value === undefined) return;
  try {
    return cursorShape.parse(JSON.parse(Buffer.from(value, "base64url").toString("utf8")));
  } catch {
    throw new HttpError(400, "INVALID_JOB_CURSOR", "The job listing page cursor is invalid.");
  }
}

function pageOf<T extends { id: string }>(rows: T[], timestamp: (entry: T) => string) {
  const listings = rows.slice(0, pageSize);
  const last = listings.at(-1);
  return {
    listings,
    nextCursor: last && rows.length > pageSize
      ? Buffer.from(JSON.stringify({ at: timestamp(last), id: last.id })).toString("base64url") : undefined,
  };
}

function vacancyFields(sql: Sql) {
  return sql`_id AS id, title, organization, sector, employment_type, location, description, eligibility,
    deadline, source_url, status, revision,
    CASE WHEN deadline > statement_timestamp() THEN 'open' ELSE 'closed' END AS availability`;
}

export async function jobVacancies(admin: boolean, filters: {
  q?: string; sector?: JobSector; location?: string; employmentType?: JobEmploymentType;
  availability?: "open" | "closed" | "all"; status?: JobListingStatus; cursor?: string;
}) {
  const sql = db();
  const cursor = readCursor(filters.cursor);
  const availability = filters.availability ?? (admin ? "all" : "open");
  const keywords = filters.q?.trim().split(/\s+/u).filter(Boolean) ?? [];
  const rows = await sql<JobVacancy[]>`
    SELECT ${vacancyFields(sql)} FROM job_vacancies
    WHERE ${admin ? sql`TRUE` : sql`status = 'published'`}
      ${filters.status ? sql`AND status = ${filters.status}` : sql``}
      ${filters.sector ? sql`AND sector = ${filters.sector}` : sql``}
      ${filters.employmentType ? sql`AND employment_type = ${filters.employmentType}` : sql``}
      ${filters.location ? sql`AND strpos(lower(location), lower(${filters.location})) > 0` : sql``}
      ${availability === "open" ? sql`AND deadline > statement_timestamp()` : sql``}
      ${availability === "closed" ? sql`AND deadline <= statement_timestamp()` : sql``}
      ${keywords.length ? sql`AND NOT EXISTS (
        SELECT 1 FROM unnest(${keywords}::text[]) terms(term)
        WHERE strpos(lower(concat_ws(' ', title, organization, location, description, eligibility)), lower(term)) = 0
      )` : sql``}
      ${cursor ? sql`AND (deadline, _id) > (${cursor.at}::timestamptz, ${cursor.id})` : sql``}
    ORDER BY deadline, _id LIMIT ${pageSize + 1}
  `;
  return pageOf(rows, (entry) => new Date(entry.deadline).toISOString());
}

export async function jobVacancy(id: string, admin = false) {
  const sql = db();
  const [listing] = await sql<JobVacancy[]>`SELECT ${vacancyFields(sql)} FROM job_vacancies
    WHERE _id = ${id} AND (${admin} OR status = 'published')`;
  if (!listing) throw missing();
  return listing;
}

function vacancyInput(input: JobVacancyDraft, actor: string) {
  return {
    title: input.title, organization: input.organization, sector: input.sector, employment_type: input.employmentType,
    location: input.location, description: input.description, eligibility: input.eligibility,
    deadline: new Date(input.deadline), source_url: input.sourceUrl, updated_by: actor,
  };
}

export async function createVacancy(input: JobVacancyDraft, actor: string) {
  const sql = db();
  const id = newId();
  await sql`INSERT INTO job_vacancies ${sql({ ...vacancyInput(input, actor), _id: id })}`;
  return jobVacancy(id, true);
}

async function requireCurrentRevision(id: string) {
  await jobVacancy(id, true);
  throw new HttpError(409, "JOB_VACANCY_CHANGED", "This listing changed. Reload it before making changes.");
}

export async function editVacancy(id: string, revision: number, input: JobVacancyDraft, actor: string) {
  const sql = db();
  const [listing] = await sql<JobVacancy[]>`UPDATE job_vacancies SET ${sql(vacancyInput(input, actor))},
    revision = revision + 1, updated_at = now() WHERE _id = ${id} AND revision = ${revision}
    RETURNING ${vacancyFields(sql)}`;
  return listing ?? requireCurrentRevision(id);
}

export async function changeVacancyPublication(id: string, revision: number, status: "published" | "archived", actor: string) {
  const sql = db();
  const [listing] = await sql<JobVacancy[]>`UPDATE job_vacancies SET status = ${status}, revision = revision + 1,
    updated_by = ${actor}, updated_at = now() WHERE _id = ${id} AND revision = ${revision}
      AND (${status} = 'archived' OR deadline > statement_timestamp()) RETURNING ${vacancyFields(sql)}`;
  if (listing) return listing;
  const current = await jobVacancy(id, true);
  if (current.revision !== revision) throw new HttpError(409, "JOB_VACANCY_CHANGED", "This listing changed. Reload it before making changes.");
  throw new HttpError(409, "JOB_DEADLINE_PASSED", "Set a future application deadline before publishing.");
}

async function savedRows(userId: string, cursor?: Cursor, id?: string) {
  const sql = db();
  return sql<SavedJobVacancy[]>`
    SELECT v._id AS id, s.saved_at,
      CASE WHEN v.status = 'published' THEN v.title ELSE s.saved_title END AS title,
      CASE WHEN v.status = 'published' THEN v.organization ELSE s.saved_organization END AS organization,
      CASE WHEN v.status = 'published' THEN v.deadline ELSE s.saved_deadline END AS deadline,
      CASE WHEN v.status <> 'published' THEN 'unavailable'
        WHEN v.deadline <= statement_timestamp() THEN 'closed' ELSE 'open' END AS availability
    FROM saved_job_vacancies s JOIN job_vacancies v ON v._id = s.vacancy_id
    WHERE s.user_id = ${userId}
      ${id ? sql`AND s.vacancy_id = ${id}` : sql``}
      ${cursor ? sql`AND (s.saved_at, s.vacancy_id) < (${cursor.at}::timestamptz, ${cursor.id})` : sql``}
    ORDER BY s.saved_at DESC, s.vacancy_id DESC LIMIT ${pageSize + 1}
  `;
}

export async function savedVacancies(userId: string, cursor?: string) {
  return pageOf(await savedRows(userId, readCursor(cursor)), (entry) => new Date(entry.savedAt).toISOString());
}

export async function savedVacancy(userId: string, id: string) {
  const [entry] = await savedRows(userId, undefined, id);
  if (!entry) throw new HttpError(404, "SAVED_JOB_NOT_FOUND", "Saved listing not found.");
  return entry;
}

export async function saveVacancy(userId: string, id: string) {
  const [saved] = await db()`
    INSERT INTO saved_job_vacancies (user_id, vacancy_id, saved_title, saved_organization, saved_deadline, saved_at)
    SELECT ${userId}, _id, title, organization, deadline, date_trunc('milliseconds', now())
    FROM job_vacancies WHERE _id = ${id} AND status = 'published'
    FOR SHARE
    ON CONFLICT (user_id, vacancy_id) DO UPDATE SET saved_at = saved_job_vacancies.saved_at RETURNING vacancy_id
  `;
  if (!saved) throw missing();
  return savedVacancy(userId, id);
}

export async function removeSavedVacancy(userId: string, id: string) {
  await db()`DELETE FROM saved_job_vacancies WHERE user_id = ${userId} AND vacancy_id = ${id}`;
}
