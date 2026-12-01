import { academicProgramFeePaise, certifiedCourseFeePaise, isAcademicProgram, languageCourseOptions, talentHuntTiers, type AdminCourse, type CourseDraft, type CourseLesson, type CourseSummary,
  type CoachingCategory, type Enrollment, type LearningModule, type TalentEntry } from "@tig/contracts";
import type { Sql, TransactionSql } from "postgres";
import { db, newId } from "../../db/database.js";
import { HttpError } from "../../http-error.js";
import { completeReadyEnrollments, entitledEnrollment } from "./progress.js";
import { pinTalentExam, requireTalentRegistration, saveTalentHunt, talentDetails } from "./talent-hunt.js";
import { pinAcademicExam, programDetails, requireProgramRegistration, saveAcademicProgram } from "./academic-program.js";
import { ensureLanguageQuiz, saveLanguageCourse } from "./language-courses.js";
import { ensureCoachingMock } from "./coaching-courses.js";
import { eligibleCertifiedListing, ensureCertifiedAssessment } from "./certified-courses.js";

type EnrollmentRow = {
  id: string; courseId: string; pricePaise: number | null; status: Enrollment["status"]; completedLessons: number;
  paymentOrderId: string | null; paymentMode: Enrollment["paymentMode"] | null;
  requiredAssessments: number; passedRequiredAssessments: number;
  certificateCode: string | null;
  languageProgress: Enrollment["languageProgress"] | null;
  coachingProgress: Enrollment["coachingProgress"] | null;
};
type AccessMode = NonNullable<Enrollment["paymentMode"]>;
const courseNotFound = () => new HttpError(404, "COURSE_NOT_FOUND", "Course not found.");
const enrollmentNotFound = () => new HttpError(404, "ENROLLMENT_NOT_FOUND", "Enrollment not found.");

function summary(course: AdminCourse): CourseSummary {
  return {
    id: course.id, module: course.module, title: course.title, description: course.description,
    pricePaise: course.pricePaise, lessonCount: course.lessonCount, talentHunt: course.talentHunt ?? undefined,
    program: course.program ?? undefined,
    languageOption: course.languageOption ?? undefined,
    coachingCategory: course.coachingCategory ?? undefined,
  };
}

export async function courses(module?: LearningModule, includeUnpublished = false, category?: CoachingCategory) {
  const sql = db();
  return sql<AdminCourse[]>`
    SELECT c._id AS id, c.module, c.title, c.description, c.price_paise, c.status, ${talentDetails(sql)} AS talent_hunt,
      ${programDetails(sql)} AS program, lc.option AS language_option, cc.category AS coaching_category,
      (SELECT count(*)::int FROM learning_lessons l WHERE l.course_id = c._id) AS lesson_count
    FROM learning_courses c LEFT JOIN learning_talent_hunts th ON th.course_id = c._id
    LEFT JOIN learning_academic_programs ap ON ap.course_id = c._id
    LEFT JOIN learning_language_courses lc ON lc.course_id = c._id
    LEFT JOIN learning_coaching_courses cc ON cc.course_id = c._id
    WHERE (${includeUnpublished} OR (c.status = 'published' AND (c.module <> 'talent-hunt' OR th.assessment_id IS NOT NULL)
      AND ${eligibleCertifiedListing(sql)}))
      AND (${module ?? null}::text IS NULL OR c.module = ${module ?? null})
      AND (${category ?? null}::text IS NULL OR cc.category = ${category ?? null})
    ORDER BY c.created_at DESC, c._id DESC
  `;
}

export async function catalog(module?: LearningModule, category?: CoachingCategory) {
  return (await courses(module, false, category)).map(summary);
}

export async function publishedCourse(module: LearningModule, courseId: string) {
  const sql = db();
  const [course] = await sql<AdminCourse[]>`
    SELECT c._id AS id, c.module, c.title, c.description, c.price_paise, c.status, ${talentDetails(sql)} AS talent_hunt,
      ${programDetails(sql)} AS program, lc.option AS language_option, cc.category AS coaching_category,
      (SELECT count(*)::int FROM learning_lessons l WHERE l.course_id = c._id) AS lesson_count
    FROM learning_courses c LEFT JOIN learning_talent_hunts th ON th.course_id = c._id
    LEFT JOIN learning_academic_programs ap ON ap.course_id = c._id
    LEFT JOIN learning_language_courses lc ON lc.course_id = c._id
    LEFT JOIN learning_coaching_courses cc ON cc.course_id = c._id
    WHERE c._id = ${courseId} AND c.module = ${module} AND c.status = 'published'
      AND (c.module <> 'talent-hunt' OR th.assessment_id IS NOT NULL)
      AND ${eligibleCertifiedListing(sql)}
  `;
  if (!course) throw courseNotFound();
  return summary(course);
}

export async function createCourse(draft: CourseDraft) {
  const id = newId();
  const { module, title, description, lessons, talentHunt, languageOption, coachingCategory } = draft;
  const pricePaise = module === "certified-courses" ? certifiedCourseFeePaise : languageOption ? languageCourseOptions[languageOption].pricePaise :
    talentHunt ? talentHuntTiers[talentHunt.tier].pricePaise : draft.program ? academicProgramFeePaise : draft.pricePaise;
  const program = await db().begin(async (sql) => {
    await sql`
      INSERT INTO learning_courses (_id, module, title, description, price_paise)
      VALUES (${id}, ${module}, ${title}, ${description}, ${pricePaise})
    `;
    const lessonRows = lessons.map(({ title, content }, index) =>
      ({ _id: newId(), course_id: id, sequence: index + 1, title, content }));
    if (lessonRows.length) await sql`INSERT INTO learning_lessons ${sql(lessonRows)}`;
    if (languageOption) await saveLanguageCourse(sql, id, languageOption, lessons, lessonRows.map(({ _id }) => _id));
    if (talentHunt) await saveTalentHunt(sql, id, talentHunt);
    if (coachingCategory) await sql`INSERT INTO learning_coaching_courses (course_id, category) VALUES (${id}, ${coachingCategory})`;
    return draft.program ? saveAcademicProgram(sql, id, module, draft.program) : undefined;
  });
  return { id, module, title, description, pricePaise, lessonCount: program ? 32 : lessons.length,
    talentHunt, program, languageOption, coachingCategory, status: "draft" } satisfies AdminCourse;
}

export async function changePublication(id: string, status: "published" | "archived") {
  return db().begin(async (sql) => {
    const [existing] = await sql<{ module: LearningModule }[]>`SELECT module FROM learning_courses
      WHERE _id = ${id} FOR NO KEY UPDATE`;
    if (!existing) throw courseNotFound();
    if (existing.module === "talent-hunt" && status === "published") await pinTalentExam(sql, id);
    if (isAcademicProgram(existing.module) && status === "published") await pinAcademicExam(sql, id, existing.module);
    if (status === "published") await ensureLanguageQuiz(sql, id, true);
    if (status === "published") await ensureCoachingMock(sql, id, true);
    if (status === "published" && existing.module === "certified-courses") await ensureCertifiedAssessment(sql, id, true);
    const [course] = await sql<AdminCourse[]>`
      UPDATE learning_courses c SET status = ${status} WHERE c._id = ${id}
      RETURNING c._id AS id, c.module, c.title, c.description, c.price_paise, c.status,
        (SELECT count(*)::int FROM learning_lessons l WHERE l.course_id = c._id) AS lesson_count,
        (SELECT ${talentDetails(sql)} FROM learning_talent_hunts th WHERE th.course_id = c._id) AS talent_hunt,
        (SELECT ${programDetails(sql)} FROM learning_academic_programs ap WHERE ap.course_id = c._id) AS program,
        (SELECT option FROM learning_language_courses WHERE course_id = c._id) AS language_option,
        (SELECT category FROM learning_coaching_courses WHERE course_id = c._id) AS coaching_category
    `;
    return course;
  });
}

async function enrollmentDetails(userId: string, accessMode: AccessMode,
  filter: { id?: string; module?: LearningModule; accessibleLimit?: number } = {}, sql: Sql | TransactionSql = db()) {
  const { id, module, accessibleLimit } = filter;
  const rows = await sql<(EnrollmentRow & Omit<AdminCourse, "id" | "status"> & { coursePricePaise: number | null })[]>`
    SELECT e._id AS id, e.course_id, e.price_paise, e.status, c.module, c.title, c.description,
      c.price_paise AS course_price_paise, o._id AS payment_order_id, o.mode AS payment_mode, ${talentDetails(sql)} AS talent_hunt,
      (SELECT count(*)::int FROM learning_lessons l WHERE l.course_id = c._id) AS lesson_count,
      (SELECT count(*)::int FROM learning_progress p WHERE p.enrollment_id = e._id) AS completed_lessons,
      ${programDetails(sql)} AS program, requirements.required_assessments, lc.option AS language_option,
      cc.category AS coaching_category,
      CASE WHEN cc.course_id IS NOT NULL THEN (
        SELECT jsonb_build_object(
          'mockTests', count(*),
          'attemptedMockTests', count(*) FILTER (WHERE EXISTS (
            SELECT 1 FROM learning_assessment_attempts t WHERE t.enrollment_id = e._id AND t.assessment_id = m.assessment_id
          )),
          'passedMockTests', count(p.assessment_id)
        )
        FROM learning_coaching_mock_tests m LEFT JOIN learning_passed_assessments p
          ON p.enrollment_id = e._id AND p.assessment_id = m.assessment_id
        WHERE m.course_id = cc.course_id
      ) END AS coaching_progress,
      CASE WHEN lc.course_id IS NOT NULL THEN jsonb_build_object(
        'speakingExercises', (SELECT count(*) FROM learning_language_lessons ll WHERE ll.course_id = c._id AND ll.skill = 'speaking'),
        'completedSpeakingExercises', (SELECT count(*) FROM learning_speaking_progress sp WHERE sp.enrollment_id = e._id)
      ) END AS language_progress,
      CASE WHEN ap.results_at > clock_timestamp() THEN 0 ELSE requirements.passed_required_assessments END AS passed_required_assessments,
      CASE WHEN e.status = 'completed' AND (cert.payment_mode IS NULL OR cert.payment_mode = ${accessMode})
        THEN cert.verification_code END AS certificate_code
    FROM learning_enrollments e JOIN learning_courses c ON c._id = e.course_id
    LEFT JOIN orders o ON o.enrollment_id = e._id
    LEFT JOIN learning_talent_hunts th ON th.course_id = c._id
    LEFT JOIN learning_academic_programs ap ON ap.course_id = c._id
    LEFT JOIN learning_language_courses lc ON lc.course_id = c._id
    LEFT JOIN learning_coaching_courses cc ON cc.course_id = c._id
    LEFT JOIN learning_certificates cert ON cert.enrollment_id = e._id
    CROSS JOIN LATERAL (
      SELECT count(*)::int AS required_assessments, count(p.assessment_id)::int AS passed_required_assessments
      FROM learning_required_assessments a LEFT JOIN learning_passed_assessments p
        ON p.enrollment_id = e._id AND p.assessment_id = a.assessment_id
      WHERE a.course_id = e.course_id
    ) requirements
    WHERE e.user_id = ${userId} AND (${id ?? null}::text IS NULL OR e._id = ${id ?? null})
      AND (${module ?? null}::text IS NULL OR c.module = ${module ?? null})
      ${accessibleLimit ? sql`AND e.status IN ('active', 'completed') AND (e.price_paise = 0 OR o.mode = ${accessMode})` : sql``}
    ORDER BY e.created_at DESC, e._id DESC
    ${accessibleLimit ? sql`LIMIT ${accessibleLimit}` : sql``}
  `;
  return rows.map(({ id, courseId, module, title, description, coursePricePaise, lessonCount, pricePaise, status,
    completedLessons, paymentOrderId, paymentMode, requiredAssessments, passedRequiredAssessments,
    certificateCode, talentHunt, program, languageOption, languageProgress, coachingCategory, coachingProgress }): Enrollment => ({
    id, pricePaise, status, completedLessons, requiredAssessments, passedRequiredAssessments,
    paymentOrderId: paymentOrderId ?? undefined, paymentMode: paymentMode ?? undefined,
    certificateCode: certificateCode ?? undefined,
    languageProgress: languageProgress ?? undefined,
    coachingProgress: coachingProgress ?? undefined,
    canOpenLessons: (status === "active" || status === "completed") && (pricePaise === 0 || paymentMode === accessMode),
    course: { id: courseId, module, title, description, pricePaise: coursePricePaise, lessonCount,
      talentHunt: talentHunt ?? undefined, program: program ?? undefined, languageOption: languageOption ?? undefined,
      coachingCategory: coachingCategory ?? undefined },
  }));
}

export const enrollments = (userId: string, accessMode: AccessMode, module?: LearningModule) =>
  enrollmentDetails(userId, accessMode, { module });

export const dashboardEnrollments = (userId: string, accessMode: AccessMode, limit: number) =>
  enrollmentDetails(userId, accessMode, { accessibleLimit: limit });

export async function requestEnrollment(userId: string, module: LearningModule, courseId: string, accessMode: AccessMode, entry?: TalentEntry) {
  return db().begin(async (sql) => {
    const [course] = await sql<{ pricePaise: number | null }[]>`
      SELECT price_paise FROM learning_courses
      WHERE _id = ${courseId} AND module = ${module} AND status = 'published' FOR SHARE
    `;
    if (!course) throw courseNotFound();
    const category = module === "talent-hunt" ? await requireTalentRegistration(sql, courseId, entry, true) : undefined;
    if (isAcademicProgram(module)) await requireProgramRegistration(sql, courseId, userId, accessMode);
    const certified = module === "certified-courses";
    if (certified) await ensureCertifiedAssessment(sql, courseId, true);
    const status = course.pricePaise === 0 ? "active" : "requested";
    const [requested] = await sql<{ id: string }[]>`
      INSERT INTO learning_enrollments AS e (_id, user_id, course_id, price_paise, status, requires_certification_assessment)
      VALUES (${newId()}, ${userId}, ${courseId}, ${course.pricePaise}, ${status}, ${certified})
      ON CONFLICT (user_id, course_id) DO UPDATE
        SET status = excluded.status, price_paise = excluded.price_paise, created_at = now(),
          requires_certification_assessment = excluded.requires_certification_assessment
        WHERE e.status = 'cancelled'
      RETURNING _id AS id
    `;
    if (!requested) throw new HttpError(409, "ENROLLMENT_EXISTS", "You already have an enrollment or request for this course.");
    if (category) {
      await sql`INSERT INTO learning_talent_entries (enrollment_id, course_id, academic_category)
        VALUES (${requested.id}, ${courseId}, ${category})
        ON CONFLICT (enrollment_id) DO UPDATE SET academic_category = EXCLUDED.academic_category`;
    }
    return readEnrollment(userId, requested.id, accessMode, sql);
  });
}

export async function readEnrollment(userId: string, id: string, accessMode: AccessMode, sql: Sql | TransactionSql = db()) {
  const [enrollment] = await enrollmentDetails(userId, accessMode, { id }, sql);
  if (!enrollment) throw enrollmentNotFound();
  return enrollment;
}

export async function cancelRequest(userId: string, id: string, accessMode: AccessMode) {
  return db().begin(async (sql) => {
    const [locked] = await sql`
      SELECT _id FROM learning_enrollments WHERE _id = ${id} AND user_id = ${userId} FOR UPDATE
    `;
    if (!locked) throw enrollmentNotFound();
    const enrollment = await readEnrollment(userId, id, accessMode, sql);
    if (enrollment.status === "cancelled") return enrollment;
    if (enrollment.status !== "requested" || enrollment.paymentOrderId) {
      throw new HttpError(409, "ENROLLMENT_CANCELLATION_UNAVAILABLE", "Only enrollment requests without a payment order can be cancelled.");
    }
    await sql`UPDATE learning_enrollments SET status = 'cancelled' WHERE _id = ${id}`;
    return { ...enrollment, status: "cancelled" as const };
  });
}

export async function courseLessons(userId: string, courseId: string, accessMode: AccessMode) {
  const lessons = await db()<CourseLesson[]>`
    SELECT l._id AS id, l.title, l.content, p.lesson_id IS NOT NULL AS completed, s.title AS subject,
      CASE WHEN ll.lesson_id IS NOT NULL THEN
        jsonb_strip_nulls(jsonb_build_object('skill', ll.skill, 'prompt', ll.prompt, 'modelPhrase', ll.model_phrase))
      END AS language,
      CASE WHEN ll.skill = 'speaking' THEN sp.lesson_id IS NOT NULL END AS speaking_completed
    FROM learning_enrollments e JOIN learning_lessons l ON l.course_id = e.course_id
    LEFT JOIN learning_progress p ON p.lesson_id = l._id AND p.enrollment_id = e._id
    LEFT JOIN orders o ON o.enrollment_id = e._id
    LEFT JOIN learning_program_lectures lp ON lp.lesson_id = l._id
    LEFT JOIN learning_program_subjects s ON s._id = lp.subject_id
    LEFT JOIN learning_language_lessons ll ON ll.lesson_id = l._id
    LEFT JOIN learning_speaking_progress sp ON sp.lesson_id = l._id AND sp.enrollment_id = e._id
    WHERE e.user_id = ${userId} AND e.course_id = ${courseId} AND e.status IN ('active', 'completed')
      AND (e.price_paise = 0 OR o.mode = ${accessMode})
    ORDER BY l.sequence
  `;
  if (!lessons.length) throw enrollmentNotFound();
  return lessons.map((lesson) => ({
    ...lesson, subject: lesson.subject ?? undefined, language: lesson.language ?? undefined,
    speakingCompleted: lesson.speakingCompleted ?? undefined,
  }));
}

export async function completeLesson(userId: string, enrollmentId: string, lessonId: string, accessMode: AccessMode) {
  return db().begin(async (sql) => {
    const enrollment = await entitledEnrollment(sql, userId, enrollmentId, accessMode, true);
    const [lesson] = await sql<{ practiceRequired: boolean }[]>`
      SELECT COALESCE(ll.skill = 'speaking', false) AND sp.lesson_id IS NULL AS practice_required
      FROM learning_lessons l LEFT JOIN learning_language_lessons ll ON ll.lesson_id = l._id
      LEFT JOIN learning_speaking_progress sp ON sp.lesson_id = l._id AND sp.enrollment_id = ${enrollmentId}
      WHERE l._id = ${lessonId} AND l.course_id = ${enrollment.courseId}
    `;
    if (!lesson) throw new HttpError(404, "LESSON_NOT_FOUND", "Lesson not found.");
    if (lesson.practiceRequired) throw new HttpError(409, "SPEAKING_PRACTICE_REQUIRED", "Complete the spoken practice before finishing this lesson.");
    await sql`
      INSERT INTO learning_progress (enrollment_id, lesson_id, course_id) VALUES (${enrollmentId}, ${lessonId}, ${enrollment.courseId})
      ON CONFLICT (enrollment_id, lesson_id) DO NOTHING
    `;
    await completeReadyEnrollments(sql, { enrollmentId });
    return readEnrollment(userId, enrollmentId, accessMode, sql);
  });
}

export async function completeSpeakingPractice(userId: string, enrollmentId: string, lessonId: string, accessMode: AccessMode) {
  return db().begin(async (sql) => {
    const { courseId } = await entitledEnrollment(sql, userId, enrollmentId, accessMode, true);
    const [exercise] = await sql`SELECT lesson_id FROM learning_language_lessons
      WHERE lesson_id = ${lessonId} AND course_id = ${courseId} AND skill = 'speaking'`;
    if (!exercise) throw new HttpError(404, "SPEAKING_EXERCISE_NOT_FOUND", "Speaking exercise not found.");
    await sql`INSERT INTO learning_speaking_progress (enrollment_id, lesson_id, course_id)
      VALUES (${enrollmentId}, ${lessonId}, ${courseId}) ON CONFLICT (enrollment_id, lesson_id) DO NOTHING`;
    return readEnrollment(userId, enrollmentId, accessMode, sql);
  });
}
