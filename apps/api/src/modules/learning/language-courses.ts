import type { CourseDraft, LanguageCourseOption } from "@tig/contracts";
import type { TransactionSql } from "postgres";
import { HttpError } from "../../http-error.js";

export async function saveLanguageCourse(sql: TransactionSql, courseId: string, option: LanguageCourseOption,
  lessons: CourseDraft["lessons"], lessonIds: string[]) {
  await sql`INSERT INTO learning_language_courses (course_id, option) VALUES (${courseId}, ${option})`;
  const rows = lessons.map(({ language }, index) => {
    if (!language) throw new HttpError(400, "LANGUAGE_SKILL_REQUIRED", "Choose a skill for every language lesson.");
    return {
      lesson_id: lessonIds[index], course_id: courseId, skill: language.skill,
      prompt: language.skill === "speaking" ? language.prompt : null,
      model_phrase: language.skill === "speaking" ? language.modelPhrase : null,
    };
  });
  await sql`INSERT INTO learning_language_lessons ${sql(rows)}`;
}

export async function ensureLanguageQuiz(sql: TransactionSql, courseId: string, publishingCourse = false) {
  const [course] = await sql<{ needsQuiz: boolean; hasQuiz: boolean }[]>`
    SELECT (
      ${publishingCourse} OR c.status = 'published' OR EXISTS (
        SELECT 1 FROM learning_enrollments e WHERE e.course_id = c._id AND e.status IN ('requested', 'active', 'completed')
      )
    ) AS needs_quiz, EXISTS (
      SELECT 1 FROM learning_language_required_quizzes q WHERE q.course_id = c._id
    ) AS has_quiz
    FROM learning_courses c JOIN learning_language_courses lc ON lc.course_id = c._id
    WHERE c._id = ${courseId}
  `;
  if (course?.needsQuiz && !course.hasQuiz) {
    throw new HttpError(409, "LANGUAGE_QUIZ_REQUIRED", "Keep at least one required quiz published for English, or a required quiz or assessment for Foreign Languages.");
  }
}
