import type { AdminAccounts, AdminReport, PaymentMode, ReportDays } from "@tig/contracts";
import { db } from "../../db/database.js";
import type { UserRow } from "../auth/models.js";
import type { OrderRecord } from "../checkout/models.js";
import { orderView } from "../checkout/orders.js";
import type { ExamDefinition } from "../membership-exams/bank.js";
import { membershipPlans } from "../membership-exams/pricing.js";
import { examSummary } from "../membership-exams/service.js";

const accountPageSize = 25;

export async function adminAccounts(filters: { email?: string; status?: "active" | "pending"; after?: string }): Promise<AdminAccounts> {
  const sql = db();
  const records = await sql<UserRow[]>`SELECT _id, name, email, roles, status, created_at FROM users WHERE true
    ${filters.email ? sql`AND email = ${filters.email}` : sql``}
    ${filters.status ? sql`AND status = ${filters.status}` : sql``}
    ${filters.after ? sql`AND _id < ${filters.after}` : sql``}
    ORDER BY _id DESC LIMIT ${accountPageSize + 1}`;
  const accounts = records.slice(0, accountPageSize).map((user) => ({
    id: user._id.toString(), name: user.name, email: user.email, roles: user.roles,
    status: user.status, registeredAt: user.createdAt.toISOString(),
  }));
  return { accounts, nextCursor: records.length > accountPageSize ? accounts[accountPageSize - 1].id : null };
}

async function conversion(mode: PaymentMode, since: Date, now: Date): Promise<AdminReport["funnel"]> {
  const [funnel] = await db()<AdminReport["funnel"][]>`
    WITH cohort AS (SELECT _id FROM users WHERE created_at BETWEEN ${since} AND ${now}),
    eligible AS (
      SELECT a._id, a.user_id FROM exam_attempts a JOIN cohort c ON c._id = a.user_id
      WHERE a.exam->>'practice' = 'false' AND a.started_at BETWEEN ${since} AND ${now}
    )
    SELECT (SELECT count(*) FROM cohort) AS registered,
      (SELECT count(DISTINCT user_id) FROM eligible) AS started_exam,
      (SELECT count(DISTINCT a.user_id) FROM eligible a JOIN orders o ON o.attempt_id = a._id
        WHERE o.mode = ${mode} AND o.paid_at BETWEEN ${since} AND ${now}) AS paid
  `;
  return funnel;
}

export async function adminReport(mode: PaymentMode, days: ReportDays, definitions: ExamDefinition[]): Promise<AdminReport> {
  const now = new Date();
  const since = new Date(now.getTime() - days * 24 * 60 * 60_000);
  const sql = db();
  const [funnel, [placed], [captured], [members], orders] = await Promise.all([
    conversion(mode, since, now),
    sql<{ ordersPlaced: number; pendingOrders: number }[]>`SELECT count(*) AS orders_placed,
      count(*) FILTER (WHERE status = 'pending') AS pending_orders FROM orders
      WHERE kind = 'membership' AND mode = ${mode} AND created_at BETWEEN ${since} AND ${now}`,
    sql<{ capturedOrders: number; grossPaise: number; refundedPaise: number }[]>`
      SELECT count(*) AS captured_orders, COALESCE(sum((pricing->>'totalPaise')::bigint), 0)::bigint AS gross_paise,
        COALESCE(sum(refunded_paise), 0)::bigint AS refunded_paise
      FROM orders WHERE kind = 'membership' AND mode = ${mode} AND paid_at BETWEEN ${since} AND ${now}`,
    sql<{ count: number }[]>`SELECT count(*) FROM memberships WHERE mode = ${mode} AND status = 'active'
      AND starts_at <= ${now} AND ends_at > ${now}`,
    sql<OrderRecord[]>`SELECT * FROM orders WHERE kind = 'membership' AND mode = ${mode} AND created_at BETWEEN ${since} AND ${now}
      ORDER BY created_at DESC LIMIT 10`,
  ]);
  const { capturedOrders, grossPaise, refundedPaise } = captured;
  return {
    mode, days, since: since.toISOString(), generatedAt: now.toISOString(), funnel,
    payments: { ...placed, capturedOrders, grossPaise, refundedPaise, netCapturedPaise: grossPaise - refundedPaise },
    activeMemberships: members.count, orders: orders.map(orderView), examCatalog: definitions.map(examSummary), membershipPlans: membershipPlans(),
  };
}
