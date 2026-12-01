import type { PaymentMode } from "@tig/contracts";
import type { Sql, TransactionSql } from "postgres";
import { HttpError } from "../../http-error.js";

export async function entitledEnrollment(sql: Sql | TransactionSql, userId: string, enrollmentId: string, mode: PaymentMode, lock = false) {
  const [enrollment] = await sql<{ courseId: string }[]>`
    SELECT e.course_id FROM learning_enrollments e LEFT JOIN orders o ON o.enrollment_id = e._id
    WHERE e._id = ${enrollmentId} AND e.user_id = ${userId} AND e.status IN ('active', 'completed')
      AND (e.price_paise = 0 OR o.mode = ${mode}) ${lock ? sql`FOR UPDATE OF e` : sql``}
  `;
  if (!enrollment) throw new HttpError(404, "ENROLLMENT_NOT_FOUND", "Enrollment not found.");
  return enrollment;
}

export async function completeReadyEnrollments(sql: TransactionSql, scope: { enrollmentId: string } | { courseId: string }) {
  const condition = "enrollmentId" in scope ? sql`e._id = ${scope.enrollmentId}` : sql`e.course_id = ${scope.courseId}`;
  await sql`
    WITH completed AS (
      UPDATE learning_enrollments e SET status = 'completed'
      WHERE e.status = 'active' AND ${condition}
        AND (NOT e.requires_certification_assessment OR EXISTS (
          SELECT 1 FROM learning_required_assessments a WHERE a.course_id = e.course_id
        ))
        AND NOT EXISTS (
          SELECT 1 FROM learning_lessons l WHERE l.course_id = e.course_id
            AND NOT EXISTS (
              SELECT 1 FROM learning_progress p WHERE p.enrollment_id = e._id AND p.lesson_id = l._id
            )
        )
        AND NOT EXISTS (
          SELECT 1 FROM learning_required_assessments a WHERE a.course_id = e.course_id
            AND NOT EXISTS (
              SELECT 1 FROM learning_passed_assessments p WHERE p.enrollment_id = e._id AND p.assessment_id = a.assessment_id
            )
        )
        AND NOT EXISTS (
          SELECT 1 FROM learning_talent_hunts th WHERE th.course_id = e.course_id
            AND NOT EXISTS (
              SELECT 1 FROM learning_passed_assessments p WHERE p.enrollment_id = e._id AND p.assessment_id = th.assessment_id
            )
        )
        AND NOT EXISTS (
          SELECT 1 FROM learning_academic_programs ap WHERE ap.course_id = e.course_id AND (
            NOT EXISTS (SELECT 1 FROM learning_passed_program_exams p WHERE p.enrollment_id = e._id)
            OR NOT EXISTS (SELECT 1 FROM learning_program_internships i WHERE i.enrollment_id = e._id AND i.status = 'completed')
          )
        )
        AND NOT EXISTS (
          SELECT 1 FROM learning_language_courses lc WHERE lc.course_id = e.course_id
            AND NOT EXISTS (SELECT 1 FROM learning_language_required_quizzes q WHERE q.course_id = lc.course_id)
        )
        AND NOT EXISTS (
          SELECT 1 FROM learning_language_lessons ll WHERE ll.course_id = e.course_id AND ll.skill = 'speaking'
            AND NOT EXISTS (
              SELECT 1 FROM learning_speaking_progress sp WHERE sp.enrollment_id = e._id AND sp.lesson_id = ll.lesson_id
            )
        )
        AND NOT EXISTS (
          SELECT 1 FROM learning_coaching_courses cc WHERE cc.course_id = e.course_id
            AND NOT EXISTS (SELECT 1 FROM learning_coaching_mock_tests m WHERE m.course_id = cc.course_id AND m.required)
        )
      RETURNING e._id, e.user_id, e.course_id, e.price_paise
    )
    INSERT INTO learning_certificates (enrollment_id, recipient_name, course_title, payment_mode)
    SELECT e._id, COALESCE(NULLIF(btrim(u.name), ''), 'Course participant'), c.title, o.mode
    FROM completed e JOIN users u ON u._id = e.user_id
    JOIN learning_courses c ON c._id = e.course_id
    LEFT JOIN orders o ON o.enrollment_id = e._id
    WHERE e.price_paise = 0 OR o.receipt IS NOT NULL
    ON CONFLICT (enrollment_id) DO NOTHING
  `;
}
