import { jobPackageOptions, type JobPackage, type JobPackageOption, type JobPackageOrder, type PaymentMode } from "@tig/contracts";
import type { Sql, TransactionSql } from "postgres";
import { db, newId } from "../../db/database.js";
import { HttpError } from "../../http-error.js";
import type { JobPackageOrderRecord } from "../checkout/models.js";
import { paymentView } from "../checkout/orders.js";

const missing = () => new HttpError(404, "JOB_PACKAGE_NOT_FOUND", "Job application package not found.");
export const missingJobOrder = () => new HttpError(404, "ORDER_NOT_FOUND", "Job application order not found.");

export async function jobPackages(admin = false, id?: string) {
  const rows = await db()<Omit<JobPackage, "pricePaise" | "credits">[]>`
    SELECT _id AS id, option, title, description, validity_days, status
    FROM job_packages WHERE (${admin} OR status = 'published') AND (${id ?? null}::text IS NULL OR _id = ${id ?? null})
    ORDER BY CASE option WHEN '10-companies' THEN 1 WHEN '20-companies' THEN 2 WHEN '50-companies' THEN 3 ELSE 4 END, _id
    LIMIT 100`;
  return rows.map((row) => ({ ...row, credits: jobPackageOptions[row.option].credits, pricePaise: jobPackageOptions[row.option].pricePaise }));
}

export async function jobPackage(id: string, admin = false) {
  const [row] = await jobPackages(admin, id);
  if (!row) throw missing();
  return row;
}

export async function createJobPackage(input: { option: JobPackageOption; title: string; description: string; validityDays?: number }) {
  const id = newId();
  await db()`INSERT INTO job_packages (_id, option, title, description, validity_days)
    VALUES (${id}, ${input.option}, ${input.title}, ${input.description}, ${input.validityDays ?? null})`;
  return jobPackage(id, true);
}

export async function publishJobPackage(id: string, status: "published" | "archived") {
  try {
    const [saved] = await db()`UPDATE job_packages SET status = ${status} WHERE _id = ${id} RETURNING _id`;
    if (!saved) throw missing();
  } catch (cause) {
    if (cause && typeof cause === "object" && "constraint_name" in cause && cause.constraint_name === "job_package_published_option_idx") {
      throw new HttpError(409, "JOB_PACKAGE_OPTION_PUBLISHED", "Archive the current package for this option before publishing another.");
    }
    throw cause;
  }
  return jobPackage(id, true);
}

export async function createJobPackageOrder(userId: string, packageId: string, mode: PaymentMode) {
  return db().begin(async (sql) => {
    const [offer] = await sql<JobPackage[]>`SELECT option, title, validity_days FROM job_packages WHERE _id = ${packageId}
      AND status = 'published' FOR SHARE`;
    if (!offer) throw missing();
    const { credits, pricePaise } = jobPackageOptions[offer.option];
    const pricing = { title: offer.title, option: offer.option, credits, validityDays: offer.validityDays, totalPaise: pricePaise, currency: "INR" };
    const [order] = await sql<JobPackageOrderRecord[]>`INSERT INTO orders
      (_id, user_id, kind, job_package_id, mode, pricing, status, payment_status, open)
      VALUES (${newId()}, ${userId}, 'job_package', ${packageId}, ${mode}, ${sql.json(pricing)}, 'pending', 'awaiting', false)
      ON CONFLICT (job_package_id, user_id, mode) WHERE kind = 'job_package' AND status = 'pending'
      DO UPDATE SET updated_at = orders.updated_at RETURNING *`;
    return order;
  });
}

export async function ownedJobPackageOrder(userId: string, id: string) {
  const [order] = await db()<JobPackageOrderRecord[]>`SELECT * FROM orders WHERE _id = ${id} AND user_id = ${userId} AND kind = 'job_package'`;
  if (!order) throw missingJobOrder();
  return order;
}

export async function packageUse(sql: Sql | TransactionSql, id: string, mode: PaymentMode) {
  const [details] = await sql<{ used: number; active: boolean; expiresAt: Date | null; canPay: boolean }[]>`
    SELECT (
      SELECT count(*)::int FROM job_applications a WHERE a.order_id = o._id
        AND (a.status NOT IN ('rejected', 'withdrawn') OR a.sent_at IS NOT NULL)
    ) AS used, (o.mode = ${mode} AND o.status IN ('fulfilled', 'partially_refunded')
      AND (deadline.expires_at IS NULL OR deadline.expires_at > clock_timestamp())) AS active,
      deadline.expires_at, (o.mode = ${mode} AND o.status = 'pending' AND p.status = 'published') AS can_pay
    FROM orders o JOIN job_packages p ON p._id = o.job_package_id
    CROSS JOIN LATERAL (SELECT o.paid_at + (o.pricing->>'validityDays')::int * interval '24 hours' AS expires_at) deadline
    WHERE o._id = ${id}`;
  if (!details) throw missingJobOrder();
  return details;
}

export async function jobPackageOrderView(order: JobPackageOrderRecord, mode: PaymentMode): Promise<JobPackageOrder> {
  const { active, used, expiresAt, canPay } = await packageUse(db(), order._id, mode);
  const remaining = order.pricing.credits === null ? null : Math.max(0, order.pricing.credits - used);
  return { ...paymentView(order), packageId: order.jobPackageId, pricing: order.pricing, remaining, canPay,
    expiresAt: expiresAt?.toISOString(), canApply: active && (remaining === null || remaining > 0) };
}

export async function myJobPackageOrders(userId: string, mode: PaymentMode) {
  const orders = await db()<JobPackageOrderRecord[]>`SELECT * FROM orders WHERE kind = 'job_package' AND user_id = ${userId}
    ORDER BY created_at DESC, _id DESC LIMIT 100`;
  return Promise.all(orders.map((order) => jobPackageOrderView(order, mode)));
}
