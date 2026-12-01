import { minimumCoursePaymentPaise, type CourseOrder, type CoursePricing } from "@tig/contracts";
import { db, newId } from "../../db/database.js";
import { HttpError } from "../../http-error.js";
import { requireTalentRegistration } from "../learning/talent-hunt.js";
import { requireProgramRegistration } from "../learning/academic-program.js";
import type { CourseOrderRecord } from "./models.js";
import { paymentView, requireMode } from "./orders.js";
import type { CheckoutOptions } from "./razorpay.js";

export function courseOrderView(order: CourseOrderRecord, accessMode: CourseOrder["mode"]): CourseOrder {
  return {
    ...paymentView(order), enrollmentId: order.enrollmentId, pricing: order.pricing,
    canOpenLessons: order.mode === accessMode && order.receipt !== null && order.status !== "refunded",
  };
}

export async function ownedCourseOrder(userId: string, id: string) {
  const [order] = await db()<CourseOrderRecord[]>`
    SELECT * FROM orders WHERE _id = ${id} AND user_id = ${userId} AND kind = 'course'
  `;
  if (!order) throw new HttpError(404, "ORDER_NOT_FOUND", "Course order not found.");
  return order;
}

export async function createCourseOrder(userId: string, enrollmentId: string, config: CheckoutOptions) {
  return db().begin(async (sql) => {
    const [enrollment] = await sql<{ courseId: string; pricePaise: number | null; status: string }[]>`
      SELECT course_id, price_paise, status FROM learning_enrollments
      WHERE _id = ${enrollmentId} AND user_id = ${userId} FOR UPDATE
    `;
    if (!enrollment) throw new HttpError(404, "ENROLLMENT_NOT_FOUND", "Enrollment not found.");

    const [existing] = await sql<CourseOrderRecord[]>`SELECT * FROM orders WHERE enrollment_id = ${enrollmentId}`;
    if (existing) {
      requireMode(existing, config);
      return existing;
    }
    const { courseId, pricePaise, status } = enrollment;
    if (status !== "requested" || pricePaise === null || pricePaise < minimumCoursePaymentPaise) {
      throw new HttpError(409, "COURSE_PAYMENT_UNAVAILABLE", "This enrollment is not awaiting a payable course fee.");
    }
    const [course] = await sql<{ title: string; talentHunt: boolean }[]>`
      SELECT c.title, th.course_id IS NOT NULL AS talent_hunt
      FROM learning_courses c LEFT JOIN learning_talent_hunts th ON th.course_id = c._id
      WHERE c._id = ${courseId} AND c.status = 'published'
    `;
    if (!course) throw new HttpError(409, "COURSE_UNAVAILABLE", "This course is no longer accepting payments.");
    await requireTalentRegistration(sql, courseId);
    await requireProgramRegistration(sql, courseId, userId, config.mode);

    const pricing: CoursePricing = {
      courseId, title: course.title, currency: "INR", totalPaise: pricePaise, ...(course.talentHunt && { talentHunt: true }),
    };
    const [order] = await sql<CourseOrderRecord[]>`
      INSERT INTO orders (_id, user_id, kind, enrollment_id, mode, pricing, status, payment_status, open)
      VALUES (${newId()}, ${userId}, 'course', ${enrollmentId}, ${config.mode}, ${sql.json(pricing)}, 'pending', 'awaiting', false)
      RETURNING *
    `;
    return order;
  });
}
