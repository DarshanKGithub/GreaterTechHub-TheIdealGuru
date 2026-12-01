import type { Sql, TransactionSql } from "postgres";
import { HttpError } from "../../http-error.js";

export function eligibleCertifiedListing(sql: Sql) {
  return sql`(c.module <> 'certified-courses' OR EXISTS (
    SELECT 1 FROM learning_required_assessments a WHERE a.course_id = c._id
  ))`;
}

export async function ensureCertifiedAssessment(sql: TransactionSql, courseId: string, offeringCourse = false) {
  const [course] = await sql<{ needsAssessment: boolean; hasAssessment: boolean }[]>`
    SELECT (
      ${offeringCourse} OR c.status = 'published' OR EXISTS (
        SELECT 1 FROM learning_enrollments e WHERE e.course_id = c._id AND e.requires_certification_assessment
          AND e.status IN ('requested', 'active')
      )
    ) AS needs_assessment,
    EXISTS (SELECT 1 FROM learning_required_assessments a WHERE a.course_id = c._id) AS has_assessment
    FROM learning_courses c WHERE c._id = ${courseId} AND c.module = 'certified-courses'
  `;
  if (course?.needsAssessment && !course.hasAssessment) {
    throw new HttpError(409, "CERTIFICATION_ASSESSMENT_REQUIRED", "Publish at least one required assessment for this certified course.");
  }
}
