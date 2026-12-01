import { internshipOptions, type InternshipApplication, type InternshipOption, type InternshipStatus, type PaymentMode, type StaffInternshipApplication } from "@tig/contracts";
import type { TransactionSql } from "postgres";
import { db, newId } from "../../db/database.js";
import { HttpError } from "../../http-error.js";
import type { InternshipOrderRecord } from "../checkout/models.js";

export const missingApplication = () => new HttpError(404, "INTERNSHIP_APPLICATION_NOT_FOUND", "Internship application not found.");
const checkoutUnavailable = () => new HttpError(409, "INTERNSHIP_PAYMENT_UNAVAILABLE", "This application is no longer accepting payments.");

async function readApplications(userId: string | null, mode: PaymentMode, id?: string, listingId?: string) {
  const sql = db();
  const staff = userId === null;
  const rows = await sql<(Omit<StaffInternshipApplication, "orderId" | "placement"> & {
    orderId: string | null; placement: InternshipApplication["placement"] | null;
  })[]>`
    SELECT a._id AS id, a.listing_id, l.title, l.organization, l.option, a.status, a.created_at, o._id AS order_id,
      a.status = 'approved' AND l.status = 'published' AND (o.mode IS NULL OR o.mode = ${mode}) AS can_pay,
      CASE WHEN a.status IN ('active', 'completed') AND (${staff} OR o.mode = ${mode})
        THEN a.placement || jsonb_build_object('startsOn', a.starts_on, 'endsOn', a.ends_on) END AS placement
      ${staff ? sql`, u.name AS applicant_name, u.email AS applicant_email, a.statement` : sql``}
    FROM internship_applications a JOIN internship_listings l ON l._id = a.listing_id JOIN users u ON u._id = a.user_id
      LEFT JOIN orders o ON o.internship_application_id = a._id
    WHERE (${userId}::text IS NULL OR a.user_id = ${userId}) AND (${id ?? null}::text IS NULL OR a._id = ${id ?? null})
      AND (${listingId ?? null}::text IS NULL OR a.listing_id = ${listingId ?? null})
    ORDER BY a.created_at DESC, a._id DESC LIMIT 100`;
  return rows.map(({ orderId, placement, ...application }) => ({
    ...application, orderId: orderId ?? undefined, placement: placement ?? undefined,
  }));
}

export const myInternships = (userId: string, mode: PaymentMode): Promise<InternshipApplication[]> => readApplications(userId, mode);
export const listingApplications = (listingId: string, mode: PaymentMode) => readApplications(null, mode, undefined, listingId);

export async function staffInternshipApplication(id: string, mode: PaymentMode) {
  const [application] = await readApplications(null, mode, id);
  if (!application) throw missingApplication();
  return application;
}

export async function internshipApplication(userId: string | null, mode: PaymentMode, id: string): Promise<InternshipApplication> {
  const [application] = await readApplications(userId, mode, id);
  if (!application) throw missingApplication();
  return application;
}

export async function applyForInternship(userId: string, listingId: string, statement: string, mode: PaymentMode) {
  const id = await db().begin(async (sql) => {
    const [listing] = await sql`SELECT _id FROM internship_listings WHERE _id = ${listingId} AND status = 'published'
      AND verified_at IS NOT NULL AND deadline > clock_timestamp() FOR SHARE`;
    if (!listing) throw new HttpError(409, "INTERNSHIP_APPLICATIONS_CLOSED", "This listing is no longer accepting applications.");
    const [created] = await sql<{ _id: string }[]>`INSERT INTO internship_applications (_id, user_id, listing_id, statement)
      VALUES (${newId()}, ${userId}, ${listingId}, ${statement}) ON CONFLICT (listing_id, user_id) DO NOTHING RETURNING _id`;
    if (created) return created._id;
    const [existing] = await sql<{ _id: string }[]>`SELECT _id FROM internship_applications WHERE listing_id = ${listingId} AND user_id = ${userId}`;
    return existing._id;
  });
  return internshipApplication(userId, mode, id);
}

export async function reviewInternshipApplication(id: string, status: "approved" | "rejected", mode: PaymentMode) {
  const [saved] = await db()`UPDATE internship_applications a SET status = ${status} FROM internship_listings l
    WHERE a._id = ${id} AND a.listing_id = l._id AND a.status IN ('submitted', ${status})
      AND (${status} = 'rejected' OR l.status = 'published') RETURNING a._id`;
  if (!saved) throw new HttpError(409, "INTERNSHIP_REVIEW_UNAVAILABLE", "This application can no longer be reviewed.");
  return internshipApplication(null, mode, id);
}

export async function createInternshipOrder(userId: string, id: string, mode: PaymentMode) {
  return db().begin(async (sql) => {
    const [application] = await sql<{ status: InternshipStatus; published: boolean; option: InternshipOption; title: string }[]>`
      SELECT a.status, l.status = 'published' AS published, l.option, l.title
      FROM internship_applications a JOIN internship_listings l ON l._id = a.listing_id
      WHERE a._id = ${id} AND a.user_id = ${userId} FOR UPDATE OF a FOR SHARE OF l`;
    if (!application) throw missingApplication();
    const [existing] = await sql<InternshipOrderRecord[]>`SELECT * FROM orders WHERE internship_application_id = ${id}`;
    if (existing) {
      if (existing.mode !== mode) throw new HttpError(409, "ORDER_MODE_CHANGED", "This order belongs to another payment environment.");
      return existing;
    }
    if (application.status !== "approved" || !application.published) throw checkoutUnavailable();
    const pricing = { title: application.title, currency: "INR", totalPaise: internshipOptions[application.option].pricePaise };
    const [order] = await sql<InternshipOrderRecord[]>`INSERT INTO orders
      (_id, user_id, kind, internship_application_id, mode, pricing, status, payment_status, open)
      VALUES (${newId()}, ${userId}, 'internship', ${id}, ${mode}, ${sql.json(pricing)}, 'pending', 'awaiting', false) RETURNING *`;
    return order;
  });
}

export async function requireInternshipPayment(id: string) {
  const [application] = await db()`SELECT a._id FROM internship_applications a JOIN internship_listings l ON l._id = a.listing_id
    WHERE a._id = ${id} AND a.status = 'approved' AND l.status = 'published'`;
  if (!application) throw checkoutUnavailable();
}

export async function settleInternship(sql: TransactionSql, id: string, refunded: boolean) {
  const [application] = await sql<{ status: InternshipStatus }[]>`UPDATE internship_applications SET status = CASE
      WHEN ${refunded} THEN 'refunded' WHEN status = 'approved' THEN 'active' ELSE status END
    WHERE _id = ${id} RETURNING status`;
  return application.status === "withdrawn" ? "refund_pending" : "fulfilled";
}

export async function withdrawInternship(userId: string | null, id: string, mode: PaymentMode) {
  const withdraw = () => db().begin(async (sql) => {
    const [order] = await sql<{ _id: string }[]>`SELECT _id FROM orders WHERE internship_application_id = ${id}
      AND (${userId}::text IS NULL OR user_id = ${userId}) FOR UPDATE`;
    const [application] = await sql<{ status: InternshipStatus }[]>`SELECT status FROM internship_applications WHERE _id = ${id}
      AND (${userId}::text IS NULL OR user_id = ${userId}) FOR UPDATE`;
    if (!application) throw missingApplication();
    if (application.status === "withdrawn") return true;
    if (!["submitted", "approved", "active"].includes(application.status)) {
      throw new HttpError(409, "INTERNSHIP_WITHDRAWAL_UNAVAILABLE", "This application can no longer be withdrawn.");
    }
    // An order created during withdrawal may have settled before the application lock was acquired.
    // Retry in order-then-application lock order when that happens.
    if (!order && application.status === "active") return false;
    await sql`UPDATE internship_applications SET status = 'withdrawn' WHERE _id = ${id}`;
    if (order) {
      await sql`UPDATE orders SET status = 'refund_pending', updated_at = now(),
        refund_request = COALESCE(refund_request, ${sql.json({ reason: "Internship application withdrawn.", requestedAt: new Date().toISOString() })})
        WHERE _id = ${order._id} AND status IN ('fulfilled', 'partially_refunded')`;
    }
    return true;
  });
  if (!(await withdraw()) && !(await withdraw())) throw checkoutUnavailable();
  return internshipApplication(userId, mode, id);
}
