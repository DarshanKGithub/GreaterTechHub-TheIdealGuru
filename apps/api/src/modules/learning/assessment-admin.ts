import type { AdminAssessment, AssessmentDraft, AssessmentSummary } from "@tig/contracts";
import type { Sql, TransactionSql } from "postgres";
import { db, newId } from "../../db/database.js";
import { HttpError } from "../../http-error.js";
import { completeReadyEnrollments } from "./progress.js";
import { lockAssessmentConfiguration } from "./talent-hunt.js";
import { ensureLanguageQuiz } from "./language-courses.js";
import { coachingCategory, ensureCoachingMock, validateCoachingMock } from "./coaching-courses.js";
import { ensureCertifiedAssessment } from "./certified-courses.js";

type Version = { version: number; revision: number; definition: AssessmentDraft };
type AdminRow = { id: string; archived: boolean; published: Version | null; draft: Version | null };

export function assessmentSummary(id: string, { version, definition }: Pick<Version, "version" | "definition">): AssessmentSummary {
  const { title, kind, durationMinutes, passPercent, maxAttempts, required, questions } = definition;
  return { id, version, title, kind, durationMinutes, passPercent, maxAttempts, required, questionCount: questions.length };
}

const missing = () => new HttpError(404, "ASSESSMENT_NOT_FOUND", "Assessment not found.");
const changed = () => new HttpError(409, "ASSESSMENT_DRAFT_CHANGED", "The draft changed. Reload the assessments before continuing.");

async function rows(sql: Sql | TransactionSql, courseId: string, id?: string) {
  const records = await sql<AdminRow[]>`
    SELECT a._id AS id, a.archived,
      CASE WHEN p.version IS NOT NULL THEN jsonb_build_object('version', p.version, 'definition', p.definition) END AS published,
      CASE WHEN d.version IS NOT NULL THEN jsonb_build_object(
        'version', d.version, 'revision', d.revision, 'definition', d.definition
      ) END AS draft
    FROM learning_assessments a
    LEFT JOIN learning_assessment_versions p ON p.assessment_id = a._id AND p.status = 'published'
    LEFT JOIN learning_assessment_versions d ON d.assessment_id = a._id AND d.status = 'draft'
    WHERE a.course_id = ${courseId} AND (${id ?? null}::text IS NULL OR a._id = ${id ?? null})
    ORDER BY a.created_at, a._id
  `;
  return records.map(({ id, archived, published, draft }): AdminAssessment => ({
    id, archived,
    published: published ? assessmentSummary(id, published) : undefined,
    draft: draft ? { ...draft.definition, version: draft.version, revision: draft.revision } : undefined,
  }));
}

export async function adminAssessments(courseId: string) {
  const sql = db();
  const [course] = await sql<{ title: string; certified: boolean }[]>`
    SELECT title, module = 'certified-courses' AS certified FROM learning_courses WHERE _id = ${courseId}`;
  if (!course) throw new HttpError(404, "COURSE_NOT_FOUND", "Course not found.");
  return { courseTitle: course.title, certified: course.certified,
    coachingCategory: await coachingCategory(sql, courseId), assessments: await rows(sql, courseId) };
}

export async function createAssessment(courseId: string, draft: AssessmentDraft) {
  const id = newId();
  return db().begin(async (sql) => {
    await lockAssessmentConfiguration(sql, courseId);
    const [course] = await sql`SELECT _id FROM learning_courses WHERE _id = ${courseId} FOR SHARE`;
    if (!course) throw new HttpError(404, "COURSE_NOT_FOUND", "Course not found.");
    await validateCoachingMock(sql, courseId, draft);
    await sql`INSERT INTO learning_assessments (_id, course_id) VALUES (${id}, ${courseId})`;
    await sql`INSERT INTO learning_assessment_versions (assessment_id, version, status, definition)
      VALUES (${id}, 1, 'draft', ${sql.json(draft)})`;
    return (await rows(sql, courseId, id))[0];
  });
}

export async function changeAssessment(courseId: string, id: string,
  action: { type: "edit"; draft: AssessmentDraft; version: number; revision: number } | { type: "publish"; version: number; revision: number }
    | { type: "version" } | { type: "archive" }) {
  return db().begin(async (sql) => {
    await lockAssessmentConfiguration(sql, courseId);
    const [assessment] = await sql`
      SELECT _id FROM learning_assessments WHERE _id = ${id} AND course_id = ${courseId} FOR NO KEY UPDATE
    `;
    if (!assessment) throw missing();
    if (action.type === "edit") {
      await validateCoachingMock(sql, courseId, action.draft);
      const [updated] = await sql`
        UPDATE learning_assessment_versions SET definition = ${sql.json(action.draft)}, revision = revision + 1
        WHERE assessment_id = ${id} AND status = 'draft' AND version = ${action.version} AND revision = ${action.revision}
        RETURNING version
      `;
      if (!updated) throw changed();
    } else if (action.type === "version") {
      const [draft] = await sql`SELECT version FROM learning_assessment_versions WHERE assessment_id = ${id} AND status = 'draft'`;
      if (!draft) {
        const [created] = await sql`
          INSERT INTO learning_assessment_versions (assessment_id, version, status, definition)
          SELECT assessment_id, version + 1, 'draft', definition FROM learning_assessment_versions
          WHERE assessment_id = ${id} AND status = 'published' RETURNING version
        `;
        if (!created) throw changed();
      }
    } else if (action.type === "publish") {
      const [draft] = await sql`SELECT version FROM learning_assessment_versions
        WHERE assessment_id = ${id} AND status = 'draft' AND version = ${action.version} AND revision = ${action.revision}`;
      if (!draft) throw changed();
      await sql`UPDATE learning_assessment_versions SET status = 'retired' WHERE assessment_id = ${id} AND status = 'published'`;
      await sql`UPDATE learning_assessment_versions SET status = 'published' WHERE assessment_id = ${id} AND status = 'draft'`;
      await sql`UPDATE learning_assessments SET archived = false WHERE _id = ${id}`;
      await ensureLanguageQuiz(sql, courseId);
      await ensureCoachingMock(sql, courseId);
      await ensureCertifiedAssessment(sql, courseId);
      await completeReadyEnrollments(sql, { courseId });
    } else {
      await sql`UPDATE learning_assessments SET archived = true WHERE _id = ${id}`;
      await ensureLanguageQuiz(sql, courseId);
      await ensureCoachingMock(sql, courseId);
      await ensureCertifiedAssessment(sql, courseId);
      await completeReadyEnrollments(sql, { courseId });
    }
    return (await rows(sql, courseId, id))[0];
  });
}
