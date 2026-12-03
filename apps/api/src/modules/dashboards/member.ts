import type { MemberDashboard, PaymentMode, StudentDashboardLearning } from "@tig/contracts";
import { db } from "../../db/database.js";
import { accountView, type UserRecord } from "../auth/accounts.js";
import type { OrderRecord } from "../checkout/models.js";
import { listMemberships, listOrders, orderView } from "../checkout/orders.js";
import type { ExamDefinition } from "../membership-exams/bank.js";
import type { AttemptRecord } from "../membership-exams/models.js";
import { listExams } from "../membership-exams/service.js";
import { listResumes } from "../resumes/service.js";
import { dashboardEnrollments } from "../learning/service.js";
import { recentStudentAttempts } from "../learning/assessment-attempts.js";
import { listStudentClasses } from "../teaching/classes.js";
import { studentClassAssessments } from "../teaching/work.js";
import { upcomingLiveSessions } from "../teaching/sessions.js";

async function studentLearning(userId: string, mode: PaymentMode): Promise<StudentDashboardLearning> {
  const limit = 6;
  const [enrollments, classes, attempts, classAssessments, upcomingClassAssessments, upcomingSessions] = await Promise.all([
    dashboardEnrollments(userId, mode, limit),
    listStudentClasses(userId, limit),
    recentStudentAttempts(userId, mode, limit),
    studentClassAssessments(userId, limit),
    studentClassAssessments(userId, limit, true),
    upcomingLiveSessions({ studentId: userId }, limit),
  ]);
  return { enrollments, classes, attempts, classAssessments, upcomingClassAssessments, upcomingSessions };
}

export async function memberDashboard(
  user: UserRecord,
  definitions: ExamDefinition[],
  checkoutMode: PaymentMode | null,
): Promise<MemberDashboard> {
  const student = user.roles.includes("student");
  const [exams, memberships, recent, pending, resumes, learning] = await Promise.all([
    student ? listExams(user._id, definitions) : null,
    listMemberships(user._id, true),
    listOrders(user._id, 5),
    listOrders(user._id, 4, true),
    student ? listResumes(user._id, 3) : [],
    student ? studentLearning(user._id, checkoutMode ?? "live") : null,
  ]);
  const featuredAttempts = exams ? [...exams.currentAttempts, ...exams.previousAttempts].map(({ id }) => id) : [];
  const sql = db();
  const [linked, results] = featuredAttempts.length ? await Promise.all([
    sql<OrderRecord[]>`SELECT * FROM orders WHERE user_id = ${user._id} AND attempt_id = ANY(${featuredAttempts}::text[])`,
    sql<AttemptRecord[]>`SELECT _id, result FROM exam_attempts WHERE user_id = ${user._id}
      AND _id = ANY(${featuredAttempts}::text[]) AND status = 'graded'`,
  ]) : [[], []];
  const examResults = results.flatMap(({ _id, result }) => result
    ? [{ attemptId: _id.toString(), scorePercent: result.scorePercent, discountPercent: result.discountPercent }]
    : []);
  const orders = [...new Map([...recent, ...pending, ...linked.map(orderView)].map((order) => [order.id, order])).values()]
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  return { account: accountView(user), checkoutMode, exams, examResults, memberships, orders, resumes, learning };
}
