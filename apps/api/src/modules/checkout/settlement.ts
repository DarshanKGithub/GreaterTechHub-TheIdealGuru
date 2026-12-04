import type { RazorpayConfirmation } from "@tig/contracts";
import type { TransactionSql } from "postgres";
import { db, newId } from "../../db/database.js";
import { HttpError } from "../../http-error.js";
import { settleBooking } from "../counselling/bookings.js";
import { settleInternship } from "../internships/applications.js";
import { revokeRefundedJobResumes } from "../job-applications/applications.js";
import { settleStudyAbroad } from "../study-abroad/cases.js";
import { settleVisaCase } from "../education-visa/cases.js";
import { settleServiceRequest } from "../services/requests.js";
import { notify } from "../notifications/service.js";
import type { OrderRecord, PayableOrder } from "./models.js";
import { gatewayMismatch, orderMatches, paymentMatches, requireMode } from "./orders.js";
import { validGatewaySignature, type CheckoutOptions, type GatewayPayment } from "./razorpay.js";

export function membershipEnd(startsAt: Date, months: number) {
  const end = new Date(startsAt);
  const day = end.getUTCDate();
  end.setUTCDate(1);
  end.setUTCMonth(end.getUTCMonth() + months);
  const lastDay = new Date(end);
  lastDay.setUTCMonth(lastDay.getUTCMonth() + 1, 0);
  end.setUTCDate(Math.min(day, lastDay.getUTCDate()));
  return end;
}

export const isCaptured = (payment: GatewayPayment) =>
  payment.captured && (payment.status === "captured" || payment.status === "refunded");

const lateRefundReasons = {
  booking: "Payment arrived after the reservation was cancelled or expired.",
  internship: "Payment arrived after the internship application was withdrawn.",
  study_abroad: "Payment arrived after the admission case was cancelled.",
  education_visa: "Payment arrived after the visa case was cancelled or the quote expired or was superseded.",
  service: "Payment arrived after the service reservation was cancelled or expired.",
} as const;

export function belongsToOrder(order: PayableOrder, payment: GatewayPayment) {
  return paymentMatches(order, payment) && (!order.receipt || order.receipt.paymentId === payment.id);
}

async function recordPayment(order: PayableOrder, payment: GatewayPayment, sql: TransactionSql) {
  const key = `${order.mode}:${payment.id}`;
  const [prior] = await sql<{ orderId: string; status: string }[]>`SELECT order_id, status FROM payments WHERE _id = ${key} FOR UPDATE`;
  if (prior && prior.orderId !== order._id) throw gatewayMismatch(order);
  const terminal = prior?.status === "captured" || prior?.status === "refunded";
  if (terminal && !isCaptured(payment)) return false;
  const [stored] = await sql`INSERT INTO payments (_id, order_id, status, amount_paise, currency, refunded_paise)
    VALUES (${key}, ${order._id}, ${prior?.status === "refunded" ? "refunded" : payment.status},
      ${payment.amount}, ${payment.currency}, ${payment.amount_refunded})
    ON CONFLICT (_id) DO UPDATE SET status = EXCLUDED.status, refunded_paise = GREATEST(payments.refunded_paise, EXCLUDED.refunded_paise)
    WHERE payments.order_id = EXCLUDED.order_id RETURNING _id`;
  if (!stored) throw gatewayMismatch(order);
  return true;
}

export async function observePayment(order: PayableOrder, payment: GatewayPayment, sql: TransactionSql) {
  const accepted = await recordPayment(order, payment, sql);
  if (!accepted || order.status !== "pending") return;
  if (payment.status === "authorized" || isCaptured(payment)) {
    await sql`UPDATE orders SET payment_status = 'verifying', verifying_payment_id = ${payment.id}, updated_at = now() WHERE _id = ${order._id}`;
  } else if (payment.status === "failed" &&
    (!order.verifyingPaymentId || order.verifyingPaymentId === payment.id)) {
    await sql`UPDATE orders SET payment_status = 'failed', verifying_payment_id = NULL, updated_at = now() WHERE _id = ${order._id}`;
  }
}

async function settleMembership(order: OrderRecord, refunded: boolean, now: Date, sql: TransactionSql) {
  if (refunded) {
    await sql`UPDATE memberships SET status = 'cancelled' WHERE order_id = ${order._id} AND status = 'active'`;
    return order.membershipEndsAt;
  }
  const end = order.membershipEndsAt ?? membershipEnd(now, order.pricing.billingPeriod === "year" ? 12 : 6);
  if (!order.receipt) {
    await sql`INSERT INTO memberships (_id, user_id, order_id, mode, pricing, starts_at, ends_at, status)
      VALUES (${newId()}, ${order.userId}, ${order._id}, ${order.mode}, ${sql.json(order.pricing)}, ${now}, ${end}, 'active')`;
  }
  return end;
}

export async function applyCapture(order: PayableOrder, payment: GatewayPayment, sql: TransactionSql, refundTotal = 0) {
  if (!belongsToOrder(order, payment) || !isCaptured(payment) || refundTotal > payment.amount) throw gatewayMismatch(order);
  await recordPayment(order, payment, sql);
  const refundedPaise = Math.max(order.refundedPaise, payment.amount_refunded, refundTotal);
  const refunded = refundedPaise === order.pricing.totalPaise;
  const now = new Date();
  const receipt = order.receipt ?? { paymentId: payment.id, paidAt: now.toISOString() };
  let status = refunded ? "refunded"
    : order.status === "refund_pending" && refundedPaise === order.refundedPaise ? order.status
    : refundedPaise > 0 ? "partially_refunded" : "fulfilled";
  let membershipEndsAt: Date | null = null;
  if (order.kind === "membership") {
    membershipEndsAt = await settleMembership(order, refunded, now, sql);
    if (!refunded && !order.receipt) {
      await notify(sql, order.userId, "membership", order.mode === "test" ? "Test membership activated" : "Membership activated");
    }
  } else if (order.kind === "booking" || order.kind === "internship" || order.kind === "study_abroad" || order.kind === "education_visa" || order.kind === "service") {
    const outcome = order.kind === "booking" ? await settleBooking(sql, order.bookingId, refunded)
      : order.kind === "internship" ? await settleInternship(sql, order.internshipApplicationId, refunded)
        : order.kind === "study_abroad" ? await settleStudyAbroad(sql, order.studyAbroadCaseId, refunded)
          : order.kind === "education_visa" ? await settleVisaCase(sql, order.educationVisaQuoteId, refunded)
            : await settleServiceRequest(sql, order.serviceRequestId, refunded);
    if (outcome === "refund_pending") {
      status = "refund_pending";
      if (!order.refundRequest) {
        await sql`UPDATE orders SET refund_request = ${sql.json({
          reason: lateRefundReasons[order.kind], requestedAt: now.toISOString(),
        })} WHERE _id = ${order._id}`;
      }
    }
  } else if (order.kind === "job_package") {
    if (refunded) await revokeRefundedJobResumes(sql, order._id);
  } else if (refunded || !order.receipt) {
    const [enrollment] = await sql`UPDATE learning_enrollments SET status = ${refunded ? "refunded" : "active"}
      WHERE _id = ${order.enrollmentId}
        AND (${refunded} OR status = 'requested') RETURNING _id`;
    if (!enrollment) throw gatewayMismatch(order);
  }

  await sql`UPDATE orders SET status = ${status}, receipt = ${sql.json(receipt)}, paid_at = ${new Date(receipt.paidAt)},
    refunded_paise = ${refundedPaise}, membership_ends_at = ${membershipEndsAt}, payment_status = 'captured',
    open = ${!refunded && Boolean(membershipEndsAt && membershipEndsAt > now)}, verifying_payment_id = NULL, updated_at = now()
    WHERE _id = ${order._id}`;
}

async function loadPaymentOrder(sql: TransactionSql, id: string, lock = false) {
  const [order] = await sql<PayableOrder[]>`SELECT * FROM orders WHERE _id = ${id} ${lock ? sql`FOR UPDATE` : sql``}`;
  if (!order) throw new HttpError(404, "ORDER_NOT_FOUND", "Order not found.");
  return order;
}

export async function confirmCheckout(order: PayableOrder, input: RazorpayConfirmation, config: CheckoutOptions) {
  requireMode(order, config);
  if (!order.gatewayOrderId || order.gatewayOrderId !== input.razorpay_order_id ||
    !validGatewaySignature(`${order.gatewayOrderId}|${input.razorpay_payment_id}`, input.razorpay_signature, config.keySecret)) {
    throw new HttpError(400, "INVALID_PAYMENT_SIGNATURE", "Razorpay confirmation could not be verified.");
  }
  const payment = await config.gateway.getPayment(input.razorpay_payment_id);
  if (payment.id !== input.razorpay_payment_id || !belongsToOrder(order, payment)) throw gatewayMismatch(order);
  return db().begin(async (sql) => {
    const fresh = await loadPaymentOrder(sql, order._id, true);
    if (!belongsToOrder(fresh, payment)) throw gatewayMismatch(fresh);
    // A browser callback is only an observation. A signed event or independent reconciliation settles the order.
    await observePayment(fresh, payment, sql);
    return loadPaymentOrder(sql, order._id);
  });
}

export async function reconcileOrder(order: PayableOrder, config: CheckoutOptions) {
  requireMode(order, config);
  if (!order.gatewayOrderId) return order;
  const providerOrder = await config.gateway.getOrder(order.gatewayOrderId);
  if (!orderMatches(order, providerOrder)) throw gatewayMismatch(order);
  const payments = (await config.gateway.getOrderPayments(order.gatewayOrderId)).filter((payment) => payment.order_id === order.gatewayOrderId);
  const captured = payments.filter(isCaptured);
  if (captured.length > 1) throw gatewayMismatch(order);
  const settled = captured[0];
  if (providerOrder.status === "paid" &&
    (!settled || providerOrder.amount_paid !== order.pricing.totalPaise || providerOrder.amount_due !== 0)) {
    throw gatewayMismatch(order);
  }
  const observed = payments.find((payment) => payment.status === "authorized") ??
    payments.find((payment) => payment.id === order.verifyingPaymentId || payment.status === "failed");

  return db().begin(async (sql) => {
    const fresh = await loadPaymentOrder(sql, order._id, true);
    if (providerOrder.status === "paid" && settled) await applyCapture(fresh, settled, sql);
    else if (observed && paymentMatches(fresh, observed)) await observePayment(fresh, observed, sql);
    return loadPaymentOrder(sql, order._id);
  });
}
