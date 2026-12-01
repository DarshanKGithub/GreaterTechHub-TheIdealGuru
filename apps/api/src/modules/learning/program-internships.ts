import type { AcademicProgram, Internship, InternshipReview, PaymentMode, ProgramProgress } from "@tig/contracts";
import type { Sql, TransactionSql } from "postgres";
import { db } from "../../db/database.js";
import { HttpError } from "../../http-error.js";
import { programDetails } from "./academic-program.js";
import { completeReadyEnrollments, entitledEnrollment } from "./progress.js";

const missing = () => new HttpError(404, "PROGRAM_NOT_FOUND", "Academic program not found.");

function internshipView(sql: Sql | TransactionSql) {
  return sql`CASE WHEN i.enrollment_id IS NOT NULL THEN jsonb_strip_nulls(jsonb_build_object(
    'organization', i.organization, 'role', i.role, 'status', i.status, 'summary', i.summary, 'reviewNote', i.review_note
  )) END`;
}

async function progress(sql: Sql | TransactionSql, courseId: string, enrollmentId: string): Promise<ProgramProgress> {
  const [row] = await sql<(Omit<ProgramProgress, "internship" | "canStartInternship" | "canSubmitInternship"> & {
    internship: Internship | null; withinPlacement: boolean; placementEnded: boolean;
  })[]>`
    SELECT ${programDetails(sql)} AS program, ${internshipView(sql)} AS internship,
      clock_timestamp() >= ap.results_at AS results_released,
      EXISTS (SELECT 1 FROM learning_passed_program_exams WHERE enrollment_id = ${enrollmentId}) AS exam_passed,
      COALESCE((SELECT jsonb_agg(jsonb_build_object('id', c._id, 'title', c.title, 'module', c.module) ORDER BY later.starts_on)
        FROM learning_academic_programs later JOIN learning_courses c ON c._id = later.course_id
        WHERE later.previous_session_id = ap.course_id AND c.status = 'published' AND later.exam_opens_at > clock_timestamp()), '[]'::jsonb) AS next_sessions,
      (clock_timestamp() AT TIME ZONE 'UTC')::date >= ap.internship_starts_on
        AND (clock_timestamp() AT TIME ZONE 'UTC')::date < ap.internship_ends_on AS within_placement,
      (clock_timestamp() AT TIME ZONE 'UTC')::date >= ap.internship_ends_on AS placement_ended
    FROM learning_academic_programs ap LEFT JOIN learning_program_internships i ON i.enrollment_id = ${enrollmentId}
    WHERE ap.course_id = ${courseId}
  `;
  if (!row) throw missing();
  return {
    program: row.program, resultsReleased: row.resultsReleased, examPassed: row.examPassed, nextSessions: row.nextSessions,
    internship: row.internship ?? undefined,
    canStartInternship: row.examPassed && row.withinPlacement && !row.internship,
    canSubmitInternship: row.examPassed && row.placementEnded && row.internship?.status === "in_progress",
  };
}

export async function readProgramProgress(userId: string, enrollmentId: string, mode: PaymentMode) {
  const sql = db();
  const { courseId } = await entitledEnrollment(sql, userId, enrollmentId, mode);
  return progress(sql, courseId, enrollmentId);
}

export async function updateInternship(userId: string, enrollmentId: string, mode: PaymentMode,
  action: { type: "placement"; organization: string; role: string } | { type: "submit"; summary: string }) {
  return db().begin(async (sql) => {
    const { courseId } = await entitledEnrollment(sql, userId, enrollmentId, mode, true);
    const current = await progress(sql, courseId, enrollmentId);
    if (action.type === "placement") {
      if (!current.canStartInternship) throw new HttpError(409, "INTERNSHIP_START_UNAVAILABLE",
        "A passing result and an open internship window are required to register a placement.");
      await sql`INSERT INTO learning_program_internships (enrollment_id, course_id, organization, role)
        VALUES (${enrollmentId}, ${courseId}, ${action.organization}, ${action.role})`;
    } else {
      if (!current.canSubmitInternship) throw new HttpError(409, "INTERNSHIP_SUBMISSION_UNAVAILABLE",
        "You can submit your report after the scheduled internship ends.");
      await sql`UPDATE learning_program_internships SET status = 'submitted', summary = ${action.summary}, review_note = NULL
        WHERE enrollment_id = ${enrollmentId}`;
    }
    return progress(sql, courseId, enrollmentId);
  });
}

export async function programInternships(courseId: string, mode: PaymentMode) {
  const sql = db();
  const [course] = await sql<{ title: string; program: AcademicProgram }[]>`
    SELECT c.title, ${programDetails(sql)} AS program
    FROM learning_academic_programs ap JOIN learning_courses c ON c._id = ap.course_id WHERE ap.course_id = ${courseId}
  `;
  if (!course) throw missing();
  const reviews = await sql<InternshipReview[]>`
    SELECT i.enrollment_id, u.name AS student_name, ${internshipView(sql)} AS internship
    FROM learning_program_internships i JOIN learning_enrollments e ON e._id = i.enrollment_id
    JOIN users u ON u._id = e.user_id LEFT JOIN orders o ON o.enrollment_id = e._id
    WHERE i.course_id = ${courseId} AND e.status IN ('active', 'completed') AND (e.price_paise = 0 OR o.mode = ${mode})
    ORDER BY i.status = 'submitted' DESC, u.name, i.enrollment_id
  `;
  return { courseTitle: course.title, program: course.program, reviews };
}

export async function reviewInternship(courseId: string, enrollmentId: string, mode: PaymentMode, approve: boolean, note?: string) {
  return db().begin(async (sql) => {
    const [entry] = await sql<{ userId: string }[]>`
      SELECT user_id FROM learning_enrollments WHERE _id = ${enrollmentId} AND course_id = ${courseId}
    `;
    if (!entry) throw missing();
    await entitledEnrollment(sql, entry.userId, enrollmentId, mode, true);
    const [updated] = await sql`
      UPDATE learning_program_internships SET status = ${approve ? "completed" : "in_progress"}, review_note = ${note ?? null}
      WHERE enrollment_id = ${enrollmentId} AND status = 'submitted' RETURNING enrollment_id
    `;
    if (!updated) throw new HttpError(409, "INTERNSHIP_REVIEW_UNAVAILABLE", "There is no submitted internship report to review.");
    if (approve) await completeReadyEnrollments(sql, { enrollmentId });
    return progress(sql, courseId, enrollmentId);
  });
}
