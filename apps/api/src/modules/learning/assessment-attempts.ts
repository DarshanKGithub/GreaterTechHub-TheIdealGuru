import type {
  AssessmentAttempt, AssessmentAttemptSummary, AssessmentDraft, AssessmentResult, CourseAssessments, ExamAnswer, PaymentMode, StudentDashboardLearning,
} from "@tig/contracts";
import type { Sql, TransactionSql } from "postgres";
import { db, newId } from "../../db/database.js";
import { HttpError } from "../../http-error.js";
import { normalizeAnswers, sameAnswers } from "../assessment-answers.js";
import { assessmentSummary } from "./assessment-admin.js";
import { completeReadyEnrollments, entitledEnrollment } from "./progress.js";
import { talentCompetition } from "./talent-hunt.js";
import { academicExam } from "./academic-program.js";
import { coachingCategory } from "./coaching-courses.js";

type Attempt = {
  _id: string; assessmentId: string; version: number; number: number;
  status: AssessmentAttemptSummary["status"]; expiresAt: Date | null;
  answers: ExamAnswer[]; revision: number; result: AssessmentResult | null;
};
type DefinedAttempt = Attempt & { definition: AssessmentDraft; resultsAt: Date | null };
type PublishedAssessment = { assessmentId: string; version: number; definition: AssessmentDraft; attemptsUsed: number; passed: boolean };
const missing = () => new HttpError(404, "ASSESSMENT_NOT_FOUND", "Assessment not found.");
const expired = () => new HttpError(409, "ASSESSMENT_EXPIRED", "Time expired before the assessment was submitted.");

type AttemptOverview = Pick<Attempt, "_id" | "assessmentId" | "version" | "number" | "status" | "expiresAt" | "result">
  & { title: string; resultsAt: Date | null };

function attemptSummary(record: AttemptOverview, now: Date): AssessmentAttemptSummary {
  return {
    id: record._id, assessmentId: record.assessmentId, title: record.title, version: record.version, number: record.number,
    status: record.status === "started" && record.expiresAt && record.expiresAt <= now ? "expired" : record.status,
    result: record.resultsAt && record.resultsAt > now ? undefined : record.result ?? undefined,
    resultsAt: record.resultsAt?.toISOString(),
  };
}

export async function recentStudentAttempts(userId: string, mode: PaymentMode, limit: number): Promise<StudentDashboardLearning["attempts"]> {
  const rows = await db()<(AttemptOverview & { enrollmentId: string; courseTitle: string })[]>`
    SELECT t._id, t.enrollment_id, t.assessment_id, t.version, t.number, t.status, t.expires_at, t.result,
      v.definition->>'title' AS title, ap.results_at, c.title AS course_title
    FROM learning_assessment_attempts t JOIN learning_assessment_versions v USING (assessment_id, version)
    JOIN learning_enrollments e ON e._id = t.enrollment_id
    JOIN learning_courses c ON c._id = e.course_id
    LEFT JOIN orders o ON o.enrollment_id = e._id
    LEFT JOIN learning_academic_programs ap ON ap.course_id = t.course_id AND ap.assessment_id = t.assessment_id
    WHERE e.user_id = ${userId} AND e.status IN ('active', 'completed') AND (e.price_paise = 0 OR o.mode = ${mode})
    ORDER BY t.started_at DESC, t._id DESC LIMIT ${limit}
  `;
  const now = new Date();
  return rows.map((row) => ({ enrollmentId: row.enrollmentId, courseTitle: row.courseTitle, attempt: attemptSummary(row, now) }));
}

function view(record: DefinedAttempt): AssessmentAttempt {
  const now = new Date();
  const summary = attemptSummary({ ...record, title: record.definition.title }, now);
  const attempt = { ...summary, expiresAt: record.expiresAt?.toISOString() ?? null, serverTime: now.toISOString() };
  if (summary.status !== "started") return attempt;
  return {
    ...attempt, revision: record.revision, answers: record.answers,
    questions: record.definition.questions.map(({ id, prompt, options }) => ({ id, prompt, options })),
  };
}

export async function courseAssessments(userId: string, enrollmentId: string, mode: PaymentMode): Promise<CourseAssessments> {
  const sql = db();
  const { courseId } = await entitledEnrollment(sql, userId, enrollmentId, mode);
  const hunt = await talentCompetition(sql, enrollmentId);
  const academic = await academicExam(sql, courseId);
  const coaching = await coachingCategory(sql, courseId);
  const scheduled = hunt ?? academic;
  const versions = scheduled
    ? sql`a._id = ${scheduled.assessmentId} AND v.version = ${scheduled.version}`
    : sql`NOT a.archived AND v.status = 'published'`;
  const [published, history] = await Promise.all([
    sql<PublishedAssessment[]>`
      SELECT a._id AS assessment_id, v.version, v.definition,
        (SELECT count(*)::int FROM learning_assessment_attempts t
          WHERE t.enrollment_id = ${enrollmentId} AND t.assessment_id = a._id AND t.version = v.version) AS attempts_used,
        EXISTS (SELECT 1 FROM learning_passed_assessments p
          WHERE p.enrollment_id = ${enrollmentId} AND p.assessment_id = a._id) AS passed
      FROM learning_assessments a JOIN learning_assessment_versions v ON v.assessment_id = a._id
      WHERE a.course_id = ${courseId} AND ${versions}
      ORDER BY a.created_at, a._id
    `,
    sql<(Attempt & { title: string; resultsAt: Date | null })[]>`
      SELECT t._id, t.assessment_id, t.version, t.number, t.status, t.expires_at, t.result,
        v.definition->>'title' AS title, ap.results_at
      FROM learning_assessment_attempts t JOIN learning_assessment_versions v USING (assessment_id, version)
      LEFT JOIN learning_academic_programs ap ON ap.course_id = t.course_id AND ap.assessment_id = t.assessment_id
      WHERE t.enrollment_id = ${enrollmentId} ORDER BY t.started_at DESC, t._id DESC
    `,
  ]);
  const now = new Date();
  return {
    available: published.map((record) => {
      const summary = assessmentSummary(record.assessmentId, record);
      return { ...summary, maxAttempts: scheduled ? 1 : summary.maxAttempts, attemptsUsed: record.attemptsUsed,
        passed: record.passed && (!academic || Date.parse(academic.program.resultsAt) <= now.getTime()) };
    }),
    attempts: history.map((record) => attemptSummary(record, now)),
    talentHunt: hunt ? { ...hunt.details, canStart: hunt.canStart, entryCode: hunt.entryCode } : undefined,
    program: academic ? { ...academic.program, canStart: academic.canStart } : undefined,
    coachingCategory: coaching,
  };
}

async function loadAttempt(sql: Sql | TransactionSql, enrollmentId: string, id: string) {
  const [attempt] = await sql<DefinedAttempt[]>`
    SELECT t.*, v.definition, ap.results_at FROM learning_assessment_attempts t
    JOIN learning_assessment_versions v USING (assessment_id, version)
    LEFT JOIN learning_academic_programs ap ON ap.course_id = t.course_id AND ap.assessment_id = t.assessment_id
    WHERE t._id = ${id} AND t.enrollment_id = ${enrollmentId}
  `;
  if (!attempt) throw new HttpError(404, "ASSESSMENT_ATTEMPT_NOT_FOUND", "Assessment attempt not found.");
  return attempt;
}

export async function readAssessmentAttempt(userId: string, enrollmentId: string, id: string, mode: PaymentMode) {
  const sql = db();
  await entitledEnrollment(sql, userId, enrollmentId, mode);
  return view(await loadAttempt(sql, enrollmentId, id));
}

export async function startAssessment(userId: string, enrollmentId: string, assessmentId: string, mode: PaymentMode) {
  return db().begin(async (sql) => {
    const { courseId } = await entitledEnrollment(sql, userId, enrollmentId, mode, true);
    const hunt = await talentCompetition(sql, enrollmentId);
    const academic = await academicExam(sql, courseId);
    const scheduled = hunt ?? academic;
    if (scheduled && scheduled.assessmentId !== assessmentId) throw missing();
    await sql`
      UPDATE learning_assessment_attempts SET status = 'expired'
      WHERE enrollment_id = ${enrollmentId} AND assessment_id = ${assessmentId}
        AND status = 'started' AND expires_at <= clock_timestamp()
    `;
    const [open] = await sql<{ _id: string }[]>`
      SELECT _id FROM learning_assessment_attempts
      WHERE enrollment_id = ${enrollmentId} AND assessment_id = ${assessmentId} AND status = 'started'
    `;
    if (open) return view(await loadAttempt(sql, enrollmentId, open._id));
    if (hunt && !hunt.canStart) throw new HttpError(409, "TALENT_EXAM_CLOSED", "The Talent Hunt exam is outside its published window.");
    if (academic && !academic.canStart) throw new HttpError(409, "PROGRAM_EXAM_CLOSED", "The program exam is outside its scheduled window.");
    const version = scheduled ? sql`v.version = ${scheduled.version}` : sql`NOT a.archived AND v.status = 'published'`;
    const [published] = await sql<PublishedAssessment[]>`
      SELECT a._id AS assessment_id, v.version, v.definition,
        (SELECT count(*)::int FROM learning_assessment_attempts t
          WHERE t.enrollment_id = ${enrollmentId} AND t.assessment_id = a._id AND t.version = v.version) AS attempts_used
      FROM learning_assessments a JOIN learning_assessment_versions v ON v.assessment_id = a._id
      WHERE a._id = ${assessmentId} AND a.course_id = ${courseId} AND ${version}
    `;
    if (!published) throw missing();
    if (published.attemptsUsed >= (scheduled ? 1 : published.definition.maxAttempts)) {
      throw new HttpError(409, "ASSESSMENT_ATTEMPT_LIMIT", "You have used all attempts for this version.");
    }
    const id = newId();
    const closesAt = hunt ? new Date(hunt.details.closesAt) : academic ? new Date(academic.program.examClosesAt) : null;
    const [created] = await sql`
      INSERT INTO learning_assessment_attempts (_id, assessment_id, version, course_id, enrollment_id, number, expires_at)
      SELECT ${id}, ${assessmentId}, ${published.version}, ${courseId}, ${enrollmentId}, ${published.attemptsUsed + 1},
        LEAST(clock_timestamp() + ${published.definition.durationMinutes}::int * interval '1 minute', ${closesAt}::timestamptz)
      WHERE ${closesAt}::timestamptz IS NULL OR clock_timestamp() < ${closesAt}::timestamptz RETURNING _id
    `;
    if (!created) throw new HttpError(409, hunt ? "TALENT_EXAM_CLOSED" : "PROGRAM_EXAM_CLOSED", "The exam window has closed.");
    return view(await loadAttempt(sql, enrollmentId, id));
  });
}

export async function updateAssessmentAttempt(userId: string, enrollmentId: string, id: string, mode: PaymentMode,
  input: { answers: ExamAnswer[]; revision: number }, submit: boolean) {
  return db().begin(async (sql) => {
    await entitledEnrollment(sql, userId, enrollmentId, mode, true);
    const attempt = await loadAttempt(sql, enrollmentId, id);
    const current = view(attempt);
    if (submit && current.status === "graded") return current;
    if (current.status === "expired") throw expired();
    if (current.status !== "started") throw new HttpError(409, "ASSESSMENT_FINALIZED", "This assessment has already been submitted.");
    const answers = normalizeAnswers(input.answers, attempt.definition.questions);
    if (input.revision !== attempt.revision) {
      if (!submit && sameAnswers(answers, attempt.answers) && input.revision + 1 === attempt.revision) return current;
      throw new HttpError(409, "ASSESSMENT_ATTEMPT_CHANGED", "This attempt changed. Reload it before continuing.");
    }
    const questionCount = attempt.definition.questions.length;
    const selected = new Map(answers.map(({ questionId, optionId }) => [questionId, optionId]));
    const correctCount = attempt.definition.questions.filter(({ id, correctOptionId }) => selected.get(id) === correctOptionId).length;
    const passPercent = attempt.definition.passPercent;
    const result: AssessmentResult | null = submit ? {
      correctCount, questionCount, passPercent, scorePercent: Math.round(correctCount * 10_000 / questionCount) / 100,
      passed: correctCount * 100 >= passPercent * questionCount, submittedAt: new Date().toISOString(),
    } : null;
    const [updated] = await sql<Attempt[]>`
      UPDATE learning_assessment_attempts SET answers = ${sql.json(answers)}, revision = revision + 1,
        status = ${submit ? "graded" : "started"}, result = ${result ? sql.json(result) : null}
      WHERE _id = ${id} AND (expires_at IS NULL OR expires_at > clock_timestamp()) RETURNING *
    `;
    if (!updated) throw expired();
    if (result?.passed) await completeReadyEnrollments(sql, { enrollmentId });
    return view({ ...updated, definition: attempt.definition, resultsAt: attempt.resultsAt });
  });
}
