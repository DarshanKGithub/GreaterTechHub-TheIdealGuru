import type { MemberOnboarding, PaymentMode } from "@tig/contracts";
import { db } from "../../db/database.js";
import type { UserRecord } from "../auth/accounts.js";

export const requiresMemberOnboarding = (user: UserRecord) =>
  user.roles.length === 1 && user.roles[0] === "student";

export async function hasPaidMembership(userId: string, mode: PaymentMode) {
  const [result] = await db()<{ paid: boolean }[]>`
    SELECT EXISTS (
      SELECT 1 FROM memberships WHERE user_id = ${userId} AND mode = ${mode} AND status = 'active'
    ) AS paid
  `;
  return result.paid;
}

export async function memberOnboarding(user: UserRecord, mode: PaymentMode): Promise<MemberOnboarding> {
  if (user.roles.length === 1 && user.roles[0] === "teacher") return { step: "dashboard", workspace: "teacher" };
  if (!requiresMemberOnboarding(user)) return { step: "dashboard" };

  const sql = db();
  const userId = user._id;
  if (await hasPaidMembership(userId, mode)) {
    const [resume] = await sql<{ id: string; revision: number }[]>`
      SELECT _id AS id, revision FROM resumes WHERE user_id = ${userId}
      ORDER BY (revision > 0) DESC, updated_at DESC, _id DESC LIMIT 1
    `;
    if (resume && resume.revision > 0) return { step: "dashboard" };
    return { step: "resume", resumeId: resume?.id };
  }

  const [order] = await sql<{ id: string }[]>`
    SELECT _id AS id FROM orders WHERE user_id = ${userId} AND kind = 'membership'
      AND mode = ${mode} AND status = 'pending' ORDER BY created_at DESC, _id DESC LIMIT 1
  `;
  if (order) return { step: "payment", orderId: order.id };

  const [attempt] = await sql<{ id: string; status: "started" | "graded" }[]>`
    SELECT a._id AS id, a.status FROM exam_attempts a
    LEFT JOIN orders o ON o.attempt_id = a._id AND o.user_id = a.user_id
      AND o.kind = 'membership' AND o.mode = ${mode}
    WHERE a.user_id = ${userId} AND a.exam->>'practice' = 'false' AND o._id IS NULL
      AND (a.status = 'graded' OR (a.status = 'started' AND a.expires_at > now()))
    ORDER BY (a.status = 'graded') DESC, a.started_at DESC, a._id DESC LIMIT 1
  `;
  if (attempt?.status === "graded") return { step: "payment", attemptId: attempt.id };
  return { step: "exam", attemptId: attempt?.id };
}
