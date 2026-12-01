import { studyAbroadFeePaise, studyInIndiaFeePaise, type StudyAbroadOffering, type StudyAbroadOfferingDraft, type StudyService } from "@tig/contracts";
import { db, newId } from "../../db/database.js";
import { HttpError } from "../../http-error.js";

const missing = () => new HttpError(404, "STUDY_ABROAD_OFFERING_NOT_FOUND", "Admission offering not found.");
export const studyFee = (service: StudyService) => service === "study-in-india" ? studyInIndiaFeePaise : studyAbroadFeePaise;

export async function studyAbroadOfferings(service: StudyService, admin = false, id?: string, filters: { q?: string; state?: string } = {}) {
  const offerings = await db()<Omit<StudyAbroadOffering, "pricePaise">[]>`
    SELECT _id AS id, university, country, program, description, checklist, status, deadline,
      CASE WHEN ${admin} THEN admission ELSE admission - 'guidance' END AS admission,
      status = 'published' AND (deadline IS NULL OR deadline > now()) AS accepting_applications
    FROM study_abroad_offerings
    WHERE service = ${service} AND (${admin} OR status = 'published') AND (${id ?? null}::text IS NULL OR _id = ${id ?? null})
      AND (${filters.q ?? ""} = '' OR strpos(lower(concat_ws(' ', university, program, admission->>'city', admission->>'state')),
        lower(${filters.q ?? ""})) > 0)
      AND (${filters.state ?? ""} = '' OR lower(admission->>'state') = lower(${filters.state ?? ""}))
    ORDER BY country, university, program, _id LIMIT 100`;
  return offerings.map((row) => ({ ...row, admission: row.admission ?? undefined, deadline: row.deadline ?? undefined, pricePaise: studyFee(service) }));
}

export async function studyAbroadOffering(id: string, service: StudyService, admin = false) {
  const [offering] = await studyAbroadOfferings(service, admin, id);
  if (!offering) throw missing();
  return offering;
}

export async function createStudyAbroadOffering(input: StudyAbroadOfferingDraft, service: StudyService) {
  const id = newId();
  const sql = db();
  await sql`INSERT INTO study_abroad_offerings (_id, university, country, program, description, checklist, service, admission, deadline)
    VALUES (${id}, ${input.university}, ${input.country}, ${input.program}, ${input.description}, ${sql.json(input.checklist)}, ${service},
      ${input.admission ? sql.json(input.admission) : null}, ${input.deadline ?? null})`;
  return studyAbroadOffering(id, service, true);
}

export async function updateStudyAbroadOffering(id: string, input: StudyAbroadOfferingDraft, service: StudyService) {
  const sql = db();
  const [updated] = await sql`UPDATE study_abroad_offerings SET university = ${input.university}, country = ${input.country},
    program = ${input.program}, description = ${input.description}, checklist = ${sql.json(input.checklist)},
    admission = ${input.admission ? sql.json(input.admission) : null}, deadline = ${input.deadline ?? null}
    WHERE _id = ${id} AND service = ${service} RETURNING _id`;
  if (!updated) throw missing();
  return studyAbroadOffering(id, service, true);
}

export async function publishStudyAbroadOffering(id: string, status: "published" | "archived", service: StudyService) {
  const [updated] = await db()`UPDATE study_abroad_offerings SET status = ${status} WHERE _id = ${id} AND service = ${service}
    AND (${status} = 'archived' OR deadline IS NULL OR deadline > now()) RETURNING _id`;
  if (!updated) {
    await studyAbroadOffering(id, service, true);
    throw new HttpError(409, "STUDY_DEADLINE_PASSED", "Set a future application deadline before publishing.");
  }
  return studyAbroadOffering(id, service, true);
}
