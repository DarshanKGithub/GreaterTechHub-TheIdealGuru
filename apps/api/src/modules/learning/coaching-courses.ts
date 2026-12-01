import type { AssessmentDraft, CoachingCategory } from "@tig/contracts";
import type { Sql, TransactionSql } from "postgres";
import { HttpError } from "../../http-error.js";

export async function coachingCategory(sql: Sql | TransactionSql, courseId: string) {
  const [coaching] = await sql<{ category: CoachingCategory }[]>`
    SELECT category FROM learning_coaching_courses WHERE course_id = ${courseId}
  `;
  return coaching?.category;
}

export async function validateCoachingMock(sql: TransactionSql, courseId: string, draft: AssessmentDraft) {
  if (draft.kind === "mock_test" && draft.durationMinutes === null && await coachingCategory(sql, courseId)) {
    throw new HttpError(400, "COACHING_MOCK_TIME_REQUIRED", "Set a time limit for Competitive Coaching mock tests.");
  }
}

export async function ensureCoachingMock(sql: TransactionSql, courseId: string, publishingCourse = false) {
  const [course] = await sql<{ needsMock: boolean; hasMock: boolean }[]>`
    SELECT (
      ${publishingCourse} OR c.status = 'published' OR EXISTS (
        SELECT 1 FROM learning_enrollments e WHERE e.course_id = c._id AND e.status IN ('requested', 'active', 'completed')
      )
    ) AS needs_mock, EXISTS (
      SELECT 1 FROM learning_coaching_mock_tests m WHERE m.course_id = c._id AND m.required
    ) AS has_mock
    FROM learning_courses c JOIN learning_coaching_courses cc ON cc.course_id = c._id
    WHERE c._id = ${courseId}
  `;
  if (course?.needsMock && !course.hasMock) {
    throw new HttpError(409, "COACHING_MOCK_REQUIRED", "Keep at least one required timed mock test published for this course.");
  }
}
