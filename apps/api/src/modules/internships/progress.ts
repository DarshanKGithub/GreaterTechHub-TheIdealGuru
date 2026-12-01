import type { InternshipAssignment, InternshipAttendance, InternshipProgress, PaymentMode } from "@tig/contracts";
import type { Sql, TransactionSql } from "postgres";
import { db, newId } from "../../db/database.js";
import { HttpError } from "../../http-error.js";
import { internshipApplication, missingApplication } from "./applications.js";

const unavailable = () => new HttpError(409, "INTERNSHIP_PROGRESS_UNAVAILABLE", "This action requires an active, assigned internship.");
const missingAssignment = () => new HttpError(404, "INTERNSHIP_ASSIGNMENT_NOT_FOUND", "Assignment not found.");

async function requirePlacement(sql: Sql | TransactionSql, id: string, mode: PaymentMode, userId: string | null, write: boolean) {
  const [application] = await sql<{ startsOn: string; endsOn: string; status: string }[]>`
    SELECT a.starts_on::text, a.ends_on::text, a.status
    FROM internship_applications a JOIN orders o ON o.internship_application_id = a._id
    WHERE a._id = ${id} AND o.mode = ${mode} AND (${userId}::text IS NULL OR a.user_id = ${userId})
    ${write ? sql`FOR UPDATE OF a` : sql``}`;
  if (!application) throw missingApplication();
  if (!application.startsOn || !(application.status === "active" || (!write && application.status === "completed"))) throw unavailable();
  return application;
}

export async function internshipProgress(id: string, mode: PaymentMode, userId: string | null): Promise<InternshipProgress> {
  const sql = db();
  await requirePlacement(sql, id, mode, userId, false);
  const [attendance, assignments] = await Promise.all([
    sql<InternshipAttendance[]>`SELECT day::text, status FROM internship_attendance WHERE application_id = ${id} ORDER BY day DESC`,
    sql<InternshipAssignment[]>`SELECT _id AS id, title, instructions, submission, reviewed FROM internship_assignments
      WHERE application_id = ${id} ORDER BY created_at, _id`,
  ]);
  return { attendance, assignments };
}

export async function assignPlacement(id: string, mode: PaymentMode, input: { startsOn: string; mentor: string; instructions: string }) {
  const [saved] = await db()`UPDATE internship_applications a SET placement = ${db().json({ mentor: input.mentor, instructions: input.instructions })},
    starts_on = ${input.startsOn}::date, ends_on = CASE WHEN l.option = 'company-6-months'
      THEN (${input.startsOn}::date + interval '6 months')::date - 1
      WHEN l.option IN ('institute-45-days', 'company-45-days') THEN ${input.startsOn}::date + 44
      ELSE ${input.startsOn}::date + 59 END
    FROM internship_listings l, orders o WHERE a._id = ${id} AND l._id = a.listing_id
      AND o.internship_application_id = a._id AND o.mode = ${mode} AND a.status = 'active' AND a.placement IS NULL
    RETURNING a._id`;
  if (!saved) throw unavailable();
  return internshipApplication(null, mode, id);
}

export async function recordAttendance(id: string, mode: PaymentMode, actor: string, input: InternshipAttendance) {
  return db().begin(async (sql) => {
    const placement = await requirePlacement(sql, id, mode, null, true);
    const [record] = await sql<InternshipAttendance[]>`INSERT INTO internship_attendance (application_id, day, status, recorded_by)
      SELECT ${id}, ${input.day}::date, ${input.status}, ${actor}
      WHERE ${input.day}::date BETWEEN ${placement.startsOn}::date AND ${placement.endsOn}::date
        AND ${input.day}::date <= (clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date
      ON CONFLICT (application_id, day) DO UPDATE SET status = EXCLUDED.status, recorded_by = EXCLUDED.recorded_by
      RETURNING day::text, status`;
    if (!record) throw new HttpError(400, "INVALID_ATTENDANCE_DATE", "Choose a day within the placement that has already started.");
    return record;
  });
}

export async function createAssignment(id: string, mode: PaymentMode, input: { title: string; instructions: string }) {
  return db().begin(async (sql) => {
    await requirePlacement(sql, id, mode, null, true);
    const [assignment] = await sql<InternshipAssignment[]>`INSERT INTO internship_assignments (_id, application_id, title, instructions)
      SELECT ${newId()}, ${id}, ${input.title}, ${input.instructions}
      WHERE (SELECT count(*) FROM internship_assignments WHERE application_id = ${id}) < 50
      RETURNING _id AS id, title, instructions, submission, reviewed`;
    if (!assignment) throw new HttpError(409, "INTERNSHIP_ASSIGNMENT_LIMIT", "This internship has reached its assignment limit.");
    return assignment;
  });
}

export async function submitAssignment(id: string, assignmentId: string, mode: PaymentMode, userId: string, submission: string) {
  return db().begin(async (sql) => {
    await requirePlacement(sql, id, mode, userId, true);
    const [assignment] = await sql<InternshipAssignment[]>`UPDATE internship_assignments SET submission = ${submission}
      WHERE _id = ${assignmentId} AND application_id = ${id} AND NOT reviewed
      RETURNING _id AS id, title, instructions, submission, reviewed`;
    if (!assignment) throw new HttpError(409, "INTERNSHIP_SUBMISSION_UNAVAILABLE", "This assignment is unavailable or has already been accepted.");
    return assignment;
  });
}

export async function acceptAssignment(id: string, assignmentId: string, mode: PaymentMode) {
  return db().begin(async (sql) => {
    await requirePlacement(sql, id, mode, null, true);
    const [assignment] = await sql<InternshipAssignment[]>`UPDATE internship_assignments SET reviewed = true
      WHERE _id = ${assignmentId} AND application_id = ${id} AND submission IS NOT NULL
      RETURNING _id AS id, title, instructions, submission, reviewed`;
    if (!assignment) throw missingAssignment();
    return assignment;
  });
}

export async function completeInternship(id: string, mode: PaymentMode) {
  await db().begin(async (sql) => {
    await requirePlacement(sql, id, mode, null, true);
    const [completed] = await sql`UPDATE internship_applications a SET status = 'completed'
      WHERE _id = ${id} AND a.ends_on < (clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date
        AND EXISTS (SELECT 1 FROM internship_attendance WHERE application_id = a._id AND status = 'present')
        AND NOT EXISTS (SELECT 1 FROM internship_assignments WHERE application_id = a._id AND NOT reviewed)
      RETURNING _id`;
    if (!completed) throw new HttpError(409, "INTERNSHIP_COMPLETION_UNAVAILABLE",
      "Complete the placement dates, record attendance, and accept all assigned work before marking the internship complete.");
  });
  return internshipApplication(null, mode, id);
}
