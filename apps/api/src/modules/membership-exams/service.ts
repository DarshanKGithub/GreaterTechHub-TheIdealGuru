import type {
  ExamAnswer, ExamAttempt, ExamAttemptSummary, ExamResult, ExamSummary, MembershipExams, SavedExamAnswers,
} from "@tig/contracts";
import { db, newId } from "../../db/database.js";
import { HttpError } from "../../http-error.js";
import { normalizeAnswers, sameAnswers } from "../assessment-answers.js";
import type { ExamDefinition } from "./bank.js";
import type { AttemptRecord } from "./models.js";
import { gradePrice, pricingSnapshot } from "./pricing.js";
import { intakeTracks, lockExamIntake } from "./intake.js";


const missingAttempt = () => new HttpError(404, "ATTEMPT_NOT_FOUND", "Exam attempt not found.");
const expired = () => new HttpError(409, "ATTEMPT_EXPIRED", "Time has expired for this attempt.");
const conflict = () => new HttpError(409, "ATTEMPT_CHANGED", "This attempt changed. Reload the saved answers and try again.");

export function examSummary(exam: ExamDefinition): ExamSummary {
  const { id, category, version, durationMinutes, practice } = exam;
  return { id, category, version, durationMinutes, practice, questionCount: exam.questions.length };
}

function summary(attempt: AttemptRecord, now: Date): ExamAttemptSummary {
  const status = attempt.status === "started" && attempt.expiresAt <= now ? "expired" : attempt.status;
  return {
    id: attempt._id.toString(), exam: attempt.exam, status,
    startedAt: attempt.startedAt.toISOString(), expiresAt: attempt.expiresAt.toISOString(),
  };
}

async function ownedAttempt(userId: string, id: string) {
  const sql = db();
  const [attempt] = await sql<AttemptRecord[]>`SELECT * FROM exam_attempts WHERE _id = ${id} AND user_id = ${userId}`;
  if (!attempt) throw missingAttempt();

  if (attempt.status === "started" && attempt.expiresAt <= new Date()) {
    const [settled] = await sql<AttemptRecord[]>`UPDATE exam_attempts SET status = 'expired'
      WHERE _id = ${id} AND user_id = ${userId} AND status = 'started' AND expires_at <= clock_timestamp() RETURNING *`;
    if (settled) return settled;
    const [latest] = await sql<AttemptRecord[]>`SELECT * FROM exam_attempts WHERE _id = ${id} AND user_id = ${userId}`;
    return latest ?? attempt;
  }
  return attempt;
}

async function definitionFor(id: string) {
  const [version] = await db()<{ definition: ExamDefinition }[]>`SELECT definition FROM exam_versions WHERE _id = ${id}`;
  if (!version) throw new HttpError(503, "EXAM_UNAVAILABLE", "This exam is currently unavailable.");
  return version.definition;
}

export async function listExams(userId: string, definitions: ExamDefinition[]): Promise<MembershipExams> {
  const ids = definitions.map(({ id }) => id);
  const sql = db();
  const [current, previous, intake] = await Promise.all([
    sql<AttemptRecord[]>`SELECT * FROM exam_attempts WHERE user_id = ${userId} AND exam_id = ANY(${ids}::text[])`,
    sql<AttemptRecord[]>`SELECT * FROM exam_attempts WHERE user_id = ${userId} AND NOT (exam_id = ANY(${ids}::text[]))
      ORDER BY started_at DESC LIMIT 10`,
    intakeTracks(),
  ]);
  const exams = definitions.map((definition) => ({
    ...examSummary(definition),
    ...(!definition.practice && intake.some((track) => track.category === definition.category && !track.accepting)
      ? { acceptingNewAttempts: false } : {}),
  }));
  const now = new Date();
  return {
    exams, currentAttempts: current.map((attempt) => summary(attempt, now)),
    previousAttempts: previous.map((attempt) => summary(attempt, now)),
  };
}

export async function startExam(userId: string, id: string, definitions: ExamDefinition[]) {
  const sql = db();
  const [existing] = await sql<AttemptRecord[]>`SELECT * FROM exam_attempts WHERE user_id = ${userId} AND exam_id = ${id}`;
  if (existing) return summary(existing, new Date());
  if (!definitions.some((exam) => exam.id === id)) {
    throw new HttpError(404, "EXAM_NOT_FOUND", "This exam is no longer open for new attempts.");
  }
  const exam = await definitionFor(id);
  return sql.begin(async (transaction) => {
    if (!exam.practice && !await lockExamIntake(transaction, exam.category)) {
      const [concurrent] = await transaction<AttemptRecord[]>`SELECT * FROM exam_attempts WHERE user_id = ${userId} AND exam_id = ${id}`;
      if (concurrent) return summary(concurrent, new Date());
      throw new HttpError(409, "EXAM_INTAKE_PAUSED", "New attempts for this membership exam are paused.");
    }
    const now = new Date();
    const [created] = await transaction<AttemptRecord[]>`INSERT INTO exam_attempts
      (_id, user_id, exam_id, exam, status, started_at, expires_at, pricing)
      VALUES (${newId()}, ${userId}, ${id}, ${transaction.json(examSummary(exam))}, 'started', ${now},
        ${new Date(now.getTime() + exam.durationMinutes * 60_000)}, ${transaction.json(pricingSnapshot(exam.category))})
      ON CONFLICT (user_id, exam_id) DO NOTHING RETURNING *`;
    const attempt = created ?? (await transaction<AttemptRecord[]>`SELECT * FROM exam_attempts WHERE user_id = ${userId} AND exam_id = ${id}`)[0];
    if (!attempt) throw new Error("Exam attempt could not be opened.");
    return summary(attempt, new Date());
  });
}

export async function readAttempt(userId: string, id: string): Promise<ExamAttempt> {
  const attempt = await ownedAttempt(userId, id);
  const definition = attempt.status === "started" ? await definitionFor(attempt.examId) : undefined;
  const now = new Date();
  const view = { ...summary(attempt, now), serverTime: now.toISOString() };
  if (view.status === "expired") return { ...view, status: "expired" };
  if (view.status === "graded" && attempt.result) return { ...view, status: "graded", result: attempt.result };
  if (!definition) throw new Error("Exam attempt is missing grading data.");

  return {
    ...view, status: "started", answers: attempt.answers, revision: attempt.revision,
    questions: definition.questions.map(({ id, prompt, options }) => ({
      id, prompt, options: options.map(({ id, text }) => ({ id, text })),
    })),
  };
}

function requireOpen(attempt: AttemptRecord) {
  if (attempt.status === "graded") throw new HttpError(409, "ATTEMPT_FINALIZED", "This exam has already been submitted.");
  if (summary(attempt, new Date()).status === "expired") throw expired();
}

function saveView(attempt: AttemptRecord): SavedExamAnswers {
  return { answers: attempt.answers, revision: attempt.revision, serverTime: new Date().toISOString() };
}

export async function saveAnswers(userId: string, id: string, revision: number, answers: ExamAnswer[]) {
  const attempt = await ownedAttempt(userId, id);
  requireOpen(attempt);
  const ordered = normalizeAnswers(answers, (await definitionFor(attempt.examId)).questions, "exam");
  if (revision === attempt.revision) {
    const sql = db();
    const [updated] = await sql<AttemptRecord[]>`UPDATE exam_attempts SET answers = ${sql.json(ordered)}, revision = revision + 1
      WHERE _id = ${id} AND user_id = ${userId} AND revision = ${revision}
        AND status = 'started' AND expires_at > clock_timestamp() RETURNING *`;
    if (updated) return saveView(updated);
  }

  const latest = await ownedAttempt(userId, id);
  requireOpen(latest);
  if (revision + 1 === latest.revision && sameAnswers(latest.answers, ordered)) return saveView(latest);
  throw conflict();
}

export async function finalizeAttempt(userId: string, id: string, revision: number) {
  const attempt = await ownedAttempt(userId, id);
  if (attempt.status === "graded" && attempt.result) return attempt.result;
  requireOpen(attempt);
  if (attempt.revision !== revision) throw conflict();

  const exam = await definitionFor(attempt.examId);
  const answers = new Map(attempt.answers.map(({ questionId, optionId }) => [questionId, optionId]));
  const correct = exam.questions.filter(({ id, correctOptionId }) => answers.get(id) === correctOptionId).length;
  const result: ExamResult = {
    ...gradePrice(correct, exam.questions.length, attempt.pricing),
    practice: attempt.exam.practice, finalizedAt: new Date().toISOString(),
  };

  const sql = db();
  const [updated] = await sql<AttemptRecord[]>`UPDATE exam_attempts SET status = 'graded', result = ${sql.json(result)}
    WHERE _id = ${id} AND user_id = ${userId} AND revision = ${revision}
      AND status = 'started' AND expires_at > clock_timestamp() RETURNING *`;
  if (updated?.result) return updated.result;

  const latest = await ownedAttempt(userId, id);
  if (latest.status === "graded" && latest.result) return latest.result;
  requireOpen(latest);
  throw conflict();
}

export async function readResult(userId: string, id: string) {
  const attempt = await ownedAttempt(userId, id);
  if (attempt.status === "graded" && attempt.result) return attempt.result;
  if (summary(attempt, new Date()).status === "expired") throw expired();
  throw new HttpError(409, "RESULT_PENDING", "Submit your exam to see the result.");
}
