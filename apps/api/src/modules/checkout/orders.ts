import type { Membership, MembershipOrder, MembershipQuote, RazorpayCheckout } from "@tig/contracts";
import { db, newId } from "../../db/database.js";
import { HttpError } from "../../http-error.js";
import type { AttemptRecord } from "../membership-exams/models.js";
import { requireTalentRegistration } from "../learning/talent-hunt.js";
import { requireProgramRegistration } from "../learning/academic-program.js";
import { requireBookingHold } from "../counselling/bookings.js";
import { requireInternshipPayment } from "../internships/applications.js";
import { requireStudyAbroadPayment } from "../study-abroad/cases.js";
import { requireVisaPayment } from "../education-visa/cases.js";
import { requireServiceHold } from "../services/requests.js";
import type { MembershipRow, OrderRecord, PayableOrder, QuoteRow } from "./models.js";
import { gatewayUnavailable, type CheckoutOptions, type GatewayOrder, type GatewayPayment } from "./razorpay.js";

const quoteLifetimeMs = 15 * 60_000;
export const receiptNumber = (id: string) => `tig_${id}`;

export function paymentView(order: PayableOrder) {
  return {
    id: order._id, orderNumber: receiptNumber(order._id),
    mode: order.mode, status: order.status, paymentStatus: order.paymentStatus,
    createdAt: order.createdAt.toISOString(), refundedPaise: order.refundedPaise,
    disputeStatus: order.disputeStatus ?? undefined, refundRequestedAt: order.refundRequest?.requestedAt,
    receipt: order.receipt ?? undefined,
  };
}

export function orderView(order: OrderRecord): MembershipOrder {
  return { ...paymentView(order), attemptId: order.attemptId, pricing: order.pricing };
}

export async function createQuote(userId: string, attemptId: string, mode: CheckoutOptions["mode"]): Promise<MembershipQuote> {
  const sql = db();
  const [attempt] = await sql<AttemptRecord[]>`SELECT exam, status, result FROM exam_attempts WHERE _id = ${attemptId} AND user_id = ${userId}`;
  if (!attempt) throw new HttpError(404, "ATTEMPT_NOT_FOUND", "Exam attempt not found.");
  if (attempt.status !== "graded" || !attempt.result) {
    throw new HttpError(409, "RESULT_REQUIRED", "Submit the membership exam before checking out.");
  }
  if (attempt.exam.practice || attempt.result.practice) {
    throw new HttpError(409, "PRACTICE_EXAM", "A published membership exam is required for checkout.");
  }
  const { pricing: examPricing, discountPercent, scorePercent } = attempt.result;
  const expiresAt = new Date(Date.now() + quoteLifetimeMs);
  const pricing = { ...examPricing, discountPercent, scorePercent };
  const [quote] = await sql<QuoteRow[]>`INSERT INTO quotes (_id, user_id, attempt_id, mode, pricing, expires_at)
    VALUES (${newId()}, ${userId}, ${attemptId}, ${mode}, ${sql.json(pricing)}, ${expiresAt})
    ON CONFLICT (user_id, attempt_id, mode) DO UPDATE SET expires_at =
      CASE WHEN quotes.expires_at <= now() THEN EXCLUDED.expires_at ELSE quotes.expires_at END
    RETURNING *`;
  if (!quote) throw new Error("Quote could not be saved.");

  return { id: quote._id.toString(), attemptId, pricing: quote.pricing, expiresAt: quote.expiresAt.toISOString() };
}

export async function createOrder(userId: string, quoteId: string, mode: CheckoutOptions["mode"]) {
  return db().begin(async (sql) => {
    const [quote] = await sql<QuoteRow[]>`SELECT * FROM quotes WHERE _id = ${quoteId} AND user_id = ${userId} AND mode = ${mode} FOR UPDATE`;
    if (!quote) throw new HttpError(404, "QUOTE_NOT_FOUND", "Membership quote not found.");
    const [existing] = await sql<OrderRecord[]>`SELECT * FROM orders WHERE user_id = ${userId}
      AND attempt_id = ${quote.attemptId} AND mode = ${mode}`;
    if (existing) return existing;
    if (quote.expiresAt <= new Date()) throw new HttpError(409, "QUOTE_EXPIRED", "Get a new price quote before placing an order.");
    const category = quote.pricing.category;
    await sql`UPDATE orders SET open = false, updated_at = now()
      WHERE user_id = ${userId} AND category = ${category} AND mode = ${mode} AND open AND membership_ends_at <= now()`;
    const [created] = await sql<OrderRecord[]>`INSERT INTO orders
      (_id, user_id, attempt_id, quote_id, mode, category, pricing, status, payment_status, open)
      VALUES (${newId()}, ${userId}, ${quote.attemptId}, ${quote._id}, ${mode}, ${category},
        ${sql.json(quote.pricing)}, 'pending', 'awaiting', true)
      ON CONFLICT DO NOTHING RETURNING *`;
    if (!created) throw new HttpError(409, "MEMBERSHIP_ORDER_OPEN", "This plan already has a membership or an open order. Check your order history.");
    return created;
  });
}

export async function ownedOrder(userId: string, id: string) {
  const [order] = await db()<OrderRecord[]>`SELECT * FROM orders WHERE _id = ${id} AND user_id = ${userId} AND kind = 'membership'`;
  if (!order) throw new HttpError(404, "ORDER_NOT_FOUND", "Membership order not found.");
  return order;
}

export async function listOrders(userId: string, limit = 30, pendingOnly = false) {
  const sql = db();
  return (await sql<OrderRecord[]>`SELECT * FROM orders WHERE user_id = ${userId} AND kind = 'membership'
    ${pendingOnly ? sql`AND status = 'pending'` : sql``} ORDER BY created_at DESC LIMIT ${limit}`).map(orderView);
}

export async function listMemberships(userId: string, activeOnly = false): Promise<Membership[]> {
  const now = new Date();
  const sql = db();
  const memberships = await sql<MembershipRow[]>`SELECT * FROM memberships WHERE user_id = ${userId}
    ${activeOnly ? sql`AND status = 'active' AND starts_at <= ${now} AND ends_at > ${now}` : sql``}
    ORDER BY starts_at DESC LIMIT 30`;
  return memberships.map((member) => ({
    id: member._id.toString(), orderId: member.orderId.toString(), pricing: member.pricing, mode: member.mode,
    startsAt: member.startsAt.toISOString(), endsAt: member.endsAt.toISOString(),
    status: member.status === "active" && member.endsAt <= now ? "expired" : member.status,
  }));
}

export function requireMode(order: PayableOrder, config: CheckoutOptions) {
  if (order.mode !== config.mode) throw new HttpError(409, "ORDER_MODE_CHANGED", "This order belongs to another Razorpay environment.");
}

export function orderMatches(order: PayableOrder, upstream: GatewayOrder) {
  return upstream.amount === order.pricing.totalPaise && upstream.currency === order.pricing.currency &&
    upstream.receipt === receiptNumber(order._id) && (!order.gatewayOrderId || order.gatewayOrderId === upstream.id);
}

export function paymentMatches(order: PayableOrder, payment: GatewayPayment) {
  return Boolean(order.gatewayOrderId && order.gatewayOrderId === payment.order_id) &&
    payment.amount === order.pricing.totalPaise && payment.currency === order.pricing.currency &&
    payment.amount_refunded <= payment.amount;
}

export const gatewayMismatch = (order: PayableOrder) => {
  console.error("Razorpay verification mismatch", receiptNumber(order._id));
  return new HttpError(409, "GATEWAY_MISMATCH", "Payment details did not match this order. Contact support.");
};

async function initializeGatewayOrder(order: PayableOrder, config: CheckoutOptions) {
  const receipt = receiptNumber(order._id);
  let upstream: GatewayOrder;
  try {
    upstream = await config.gateway.createOrder(receipt, order.pricing.totalPaise);
  } catch {
    // Razorpay treats the receipt as an idempotency key. Recover orders whose original response was lost.
    const candidates = (await config.gateway.findOrders(receipt)).filter((candidate) => candidate.receipt === receipt);
    if (candidates.length > 1) throw gatewayMismatch(order);
    if (!candidates.length) throw gatewayUnavailable();
    [upstream] = candidates;
  }
  if (!orderMatches(order, upstream)) throw gatewayMismatch(order);
  const [saved] = await db()`UPDATE orders SET gateway_order_id = ${upstream.id}, updated_at = now()
    WHERE _id = ${order._id} AND status = 'pending' AND (gateway_order_id IS NULL OR gateway_order_id = ${upstream.id})
    RETURNING _id`;
  if (!saved) throw new HttpError(409, "PAYMENT_STATE_CHANGED", "Check the current order status.");
  return upstream;
}

export async function preparePayment(order: PayableOrder, config: CheckoutOptions): Promise<RazorpayCheckout> {
  requireMode(order, config);
  if (order.status !== "pending") throw new HttpError(409, "ORDER_SETTLED", "This order already has a payment.");
  if (order.kind === "course") {
    const sql = db();
    const { courseId } = order.pricing;
    const [course] = await sql`SELECT _id FROM learning_courses WHERE _id = ${courseId} AND status = 'published'`;
    if (!course) throw new HttpError(409, "COURSE_UNAVAILABLE", "This course is no longer accepting payments.");
    await requireTalentRegistration(sql, courseId);
    await requireProgramRegistration(sql, courseId, order.userId, config.mode);
  }
  if (order.kind === "booking") await requireBookingHold(order.bookingId);
  if (order.kind === "internship") await requireInternshipPayment(order.internshipApplicationId);
  if (order.kind === "study_abroad") await requireStudyAbroadPayment(order.studyAbroadCaseId);
  if (order.kind === "education_visa") await requireVisaPayment(order.educationVisaQuoteId);
  if (order.kind === "service") await requireServiceHold(order.serviceRequestId);
  if (order.kind === "job_package") {
    const [offer] = await db()`SELECT _id FROM job_packages WHERE _id = ${order.jobPackageId} AND status = 'published'`;
    if (!offer) throw new HttpError(409, "JOB_PACKAGE_UNAVAILABLE", "This package is no longer accepting payments.");
  }
  const upstream = order.gatewayOrderId
    ? await config.gateway.getOrder(order.gatewayOrderId)
    : await initializeGatewayOrder(order, config);
  if (!orderMatches(order, upstream)) throw gatewayMismatch(order);
  const pending = upstream.status === "attempted" &&
    (await config.gateway.getOrderPayments(upstream.id)).some((payment) =>
      payment.order_id === upstream.id && (payment.status === "authorized" || payment.captured),
    );
  if (upstream.status === "paid" || pending || order.paymentStatus === "verifying") {
    throw new HttpError(409, "PAYMENT_IN_PROGRESS", "Razorpay has a payment for this order. Check its status before paying again.");
  }
  return { keyId: config.keyId, orderId: upstream.id, amountPaise: order.pricing.totalPaise, currency: "INR" };
}

export async function requestRefund(order: OrderRecord, reason: string) {
  if (order.refundRequest) return order;
  const sql = db();
  const [updated] = await sql<OrderRecord[]>`UPDATE orders SET status = 'refund_pending', updated_at = now(),
      refund_request = ${sql.json({ reason, requestedAt: new Date().toISOString() })}
    WHERE _id = ${order._id} AND status IN ('fulfilled', 'partially_refunded') AND refund_request IS NULL RETURNING *`;
  if (updated) return updated;
  const latest = await ownedOrder(order.userId, order._id.toString());
  if (latest.refundRequest) return latest;
  throw new HttpError(409, "REFUND_UNAVAILABLE", "This order does not have a payment eligible for a refund request.");
}

export async function reviewOrders() {
  const orders = await db()<PayableOrder[]>`SELECT * FROM orders WHERE kind IN ('membership', 'booking', 'internship', 'job_package', 'study_abroad', 'education_visa', 'service')
    AND (status = 'refund_pending' OR dispute_status IS NOT NULL)
    ORDER BY updated_at DESC LIMIT 30`;
  return orders.map((order) => ({
    ...(order.kind === "membership" ? orderView(order) : { ...paymentView(order), pricing: order.pricing }),
    refundReason: order.refundRequest?.reason, disputeId: order.disputeId,
  }));
}
