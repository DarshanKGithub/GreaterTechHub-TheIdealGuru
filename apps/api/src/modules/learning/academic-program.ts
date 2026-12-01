import type { AcademicProgram, AcademicProgramDraft, LearningModule, PaymentMode } from "@tig/contracts";
import type { Sql, TransactionSql } from "postgres";
import { newId } from "../../db/database.js";
import { HttpError } from "../../http-error.js";

const academicTermMonths = 10;

// Program dates use UTC calendar days. Keep the start day when the target month has it.
function addMonths(value: string, months: number) {
  const date = new Date(`${value}T00:00:00Z`);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  const last = new Date(date);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  date.setUTCDate(Math.min(day, last.getUTCDate()));
  return date.toISOString().slice(0, 10);
}

export function programDetails(sql: Sql | TransactionSql) {
  return sql`CASE WHEN ap.course_id IS NOT NULL THEN jsonb_strip_nulls(jsonb_build_object(
    'startsOn', ap.starts_on, 'endsOn', ap.ends_on, 'examOpensAt', ap.exam_opens_at, 'examClosesAt', ap.exam_closes_at,
    'resultsAt', ap.results_at, 'internshipStartsOn', ap.internship_starts_on, 'internshipEndsOn', ap.internship_ends_on,
    'previousSessionId', ap.previous_session_id,
    'previousSessionTitle', (SELECT title FROM learning_courses WHERE _id = ap.previous_session_id),
    'subjects', (SELECT jsonb_agg(s.title ORDER BY s.sequence) FROM learning_program_subjects s WHERE s.course_id = ap.course_id)
  )) END`;
}

export async function saveAcademicProgram(sql: TransactionSql, courseId: string, module: LearningModule, draft: AcademicProgramDraft) {
  const { startsOn, examOpensAt, examClosesAt, internshipStartsOn, previousSessionId, subjects } = draft;
  const schooling = module === "schooling";
  const endsOn = addMonths(startsOn, academicTermMonths);
  if (!schooling && draft.endsOn !== undefined && draft.endsOn !== endsOn) {
    throw new HttpError(400, "INVALID_PROGRAM_DURATION", `College sessions run for ten calendar months and must end on ${endsOn}.`);
  }
  const examMonth = schooling ? 9 : 5;
  const monthStart = Date.parse(addMonths(startsOn, examMonth - 1));
  const monthEnd = Date.parse(addMonths(startsOn, examMonth));
  const opens = Date.parse(examOpensAt);
  const closes = Date.parse(examClosesAt);
  const resultsAt = draft.resultsAt ?? examClosesAt;
  const release = Date.parse(resultsAt);
  const internshipEndsOn = addMonths(internshipStartsOn, 2);
  if (opens < monthStart || opens >= monthEnd || closes <= opens || closes > monthEnd) {
    throw new HttpError(400, "INVALID_PROGRAM_CALENDAR", `Schedule the entire exam in month ${examMonth} and within the academic session.`);
  }
  if (release < closes || release > closes + 10 * 86_400_000 || Date.parse(internshipStartsOn) < release) {
    throw new HttpError(400, "INVALID_PROGRAM_CALENDAR",
      "Release results within 10 days after the exam, and schedule the internship on or after result release.");
  }
  if (previousSessionId) {
    const [previous] = await sql<{ title: string }[]>`
      SELECT c.title FROM learning_academic_programs ap JOIN learning_courses c ON c._id = ap.course_id
      WHERE ap.course_id = ${previousSessionId} AND c.module = ${module} AND ap.ends_on <= ${startsOn}::date
    `;
    if (!previous) throw new HttpError(400, "INVALID_PREVIOUS_SESSION", "Choose an earlier session in the same program type.");
  }
  await sql`
    INSERT INTO learning_academic_programs (course_id, starts_on, ends_on, exam_opens_at, exam_closes_at, results_at,
      internship_starts_on, internship_ends_on, previous_session_id)
    VALUES (${courseId}, ${startsOn}, ${endsOn}, ${new Date(opens)}, ${new Date(closes)}, ${new Date(release)},
      ${internshipStartsOn}, ${internshipEndsOn}, ${previousSessionId ?? null})
  `;
  for (const [index, subject] of subjects.entries()) {
    const subjectId = newId();
    await sql`INSERT INTO learning_program_subjects (_id, course_id, sequence, title)
      VALUES (${subjectId}, ${courseId}, ${index + 1}, ${subject.title})`;
    const lessons = subject.lectures.map(({ title, content }, lesson) => ({
      _id: newId(), course_id: courseId, sequence: index * 8 + lesson + 1, title, content,
    }));
    await sql`INSERT INTO learning_lessons ${sql(lessons)}`;
    await sql`INSERT INTO learning_program_lectures ${sql(lessons.map(({ _id }) =>
      ({ lesson_id: _id, course_id: courseId, subject_id: subjectId })))}`;
  }
  const [saved] = await sql<{ program: AcademicProgram }[]>`
    SELECT ${programDetails(sql)} AS program FROM learning_academic_programs ap WHERE ap.course_id = ${courseId}
  `;
  return saved.program;
}

export async function pinAcademicExam(sql: TransactionSql, courseId: string, module: LearningModule) {
  const [program] = await sql<{ assessmentId: string | null; canPublish: boolean; startsOn: string; endsOn: string }[]>`
    SELECT assessment_id, exam_opens_at > clock_timestamp() AS can_publish,
      starts_on::text, ends_on::text
    FROM learning_academic_programs WHERE course_id = ${courseId}
  `;
  if (!program) return; // Existing catalog records continue to use the general learning workflow.
  if (!program.canPublish) throw new HttpError(409, "PROGRAM_EXAM_OPENED", "Publish the program before its exam opens.");
  if (program.assessmentId) return;
  if (module === "college-programs" && program.endsOn !== addMonths(program.startsOn, academicTermMonths)) {
    throw new HttpError(409, "INVALID_PROGRAM_DURATION", "Create a new College Programs draft with a ten-month calendar before publishing.");
  }
  const exams = await sql<{ id: string; version: number; timed: boolean }[]>`
    SELECT a._id AS id, v.version, v.definition->>'durationMinutes' IS NOT NULL AS timed
    FROM learning_assessments a JOIN learning_assessment_versions v ON v.assessment_id = a._id
    WHERE a.course_id = ${courseId} AND NOT a.archived AND v.status = 'published'
  `;
  if (exams.length !== 1 || !exams[0].timed) {
    throw new HttpError(409, "PROGRAM_EXAM_REQUIRED", "Publish exactly one timed assessment before publishing this program.");
  }
  await sql`UPDATE learning_academic_programs SET assessment_id = ${exams[0].id}, version = ${exams[0].version}
    WHERE course_id = ${courseId}`;
}

export async function requireProgramRegistration(sql: Sql | TransactionSql, courseId: string, userId: string, mode: PaymentMode) {
  const [program] = await sql<{ accepting: boolean; eligible: boolean }[]>`
    SELECT c.status = 'published' AND ap.assessment_id IS NOT NULL AND ap.exam_opens_at > clock_timestamp() AS accepting,
      ap.previous_session_id IS NULL OR EXISTS (
        SELECT 1 FROM learning_enrollments e
        JOIN learning_passed_program_exams p ON p.enrollment_id = e._id
        LEFT JOIN orders o ON o.enrollment_id = e._id
        WHERE e.course_id = ap.previous_session_id AND e.user_id = ${userId} AND e.status IN ('active', 'completed')
          AND (e.price_paise = 0 OR o.mode = ${mode})
      ) AS eligible
    FROM learning_academic_programs ap JOIN learning_courses c ON c._id = ap.course_id WHERE ap.course_id = ${courseId}
  `;
  if (!program) return;
  if (!program.accepting) throw new HttpError(409, "PROGRAM_REGISTRATION_CLOSED", "Registration for this session closed when its exam opened.");
  if (!program.eligible) throw new HttpError(403, "PROGRAM_PREREQUISITE_REQUIRED", "A released pass in the previous session is required to enroll.");
}

export async function academicExam(sql: Sql | TransactionSql, courseId: string) {
  const [exam] = await sql<{ assessmentId: string; version: number; program: AcademicProgram; canStart: boolean }[]>`
    SELECT ap.assessment_id, ap.version, ${programDetails(sql)} AS program,
      clock_timestamp() >= ap.exam_opens_at AND clock_timestamp() < ap.exam_closes_at AS can_start
    FROM learning_academic_programs ap WHERE ap.course_id = ${courseId} AND ap.assessment_id IS NOT NULL
  `;
  return exam;
}

