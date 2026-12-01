import type { TransactionSql } from "postgres";
import { z } from "zod";
import { HttpError } from "../../http-error.js";
import { db } from "../../db/database.js";
import type { PayableOrder } from "./models.js";
import { orderMatches, paymentMatches } from "./orders.js";
import { gatewayOrder, gatewayPayment, gatewayPaymentId, validGatewaySignature, type CheckoutOptions } from "./razorpay.js";
import { applyCapture, belongsToOrder, isCaptured, observePayment } from "./settlement.js";

const eventEnvelope = z.object({
  event: z.string().min(1).max(100), created_at: z.number().int().nonnegative(),
  payload: z.record(z.string(), z.object({ entity: z.unknown() })),
});

const refundEntity = z.object({
  id: z.string().regex(/^rfnd_[a-zA-Z0-9]{1,48}$/), payment_id: gatewayPaymentId,
  amount: z.number().int().positive().max(Number.MAX_SAFE_INTEGER), currency: z.string(),
  status: z.literal("processed"),
});

const disputeEntity = z.object({
  id: z.string().regex(/^disp_[a-zA-Z0-9]{1,48}$/), payment_id: gatewayPaymentId,
  currency: z.string(), status: z.string().regex(/^[a-z_]{1,40}$/),
});

type Event = z.infer<typeof eventEnvelope>;
type Disposition = "applied" | "ignored" | "mismatch";
const paymentEvents = new Set(["payment.authorized", "payment.failed", "payment.captured", "order.paid", "refund.processed"]);
const terminalDisputes = new Set(["won", "lost", "closed", "accepted"]);

async function updateDispute(order: PayableOrder, event: Event, paymentId: string, sql: TransactionSql): Promise<Disposition> {
  const dispute = disputeEntity.safeParse(event.payload.dispute?.entity);
  if (!dispute.success || dispute.data.payment_id !== paymentId || dispute.data.currency !== order.pricing.currency) return "mismatch";
  if (order.disputeUpdatedAt !== null && (
    event.created_at < order.disputeUpdatedAt ||
    (event.created_at === order.disputeUpdatedAt && order.disputeStatus && terminalDisputes.has(order.disputeStatus))
  )) return "ignored";
  await sql`UPDATE orders SET dispute_id = ${dispute.data.id}, dispute_status = ${dispute.data.status},
    dispute_updated_at = ${event.created_at}, updated_at = now() WHERE _id = ${order._id}`;
  return "applied";
}

async function updateRefund(order: PayableOrder, event: Event, payment: z.infer<typeof gatewayPayment>, sql: TransactionSql): Promise<Disposition> {
  const refund = refundEntity.safeParse(event.payload.refund?.entity);
  if (!refund.success || !belongsToOrder(order, payment) || !isCaptured(payment) ||
    refund.data.payment_id !== payment.id || refund.data.currency !== payment.currency ||
    refund.data.amount > payment.amount) return "mismatch";

  const key = `${order.mode}:${refund.data.id}`;
  const [existing] = await sql<{ orderId: string; amountPaise: number }[]>`SELECT order_id, amount_paise FROM refunds WHERE _id = ${key}`;
  if (existing && (existing.orderId !== order._id || existing.amountPaise !== refund.data.amount)) return "mismatch";
  const [{ total }] = await sql<{ total: number }[]>`SELECT COALESCE(sum(amount_paise), 0)::bigint AS total FROM refunds WHERE order_id = ${order._id}`;
  const confirmed = total + (existing ? 0 : refund.data.amount);
  if (confirmed > payment.amount) return "mismatch";
  if (!existing) {
    const [stored] = await sql`INSERT INTO refunds (_id, payment_id, order_id, amount_paise, status)
      VALUES (${key}, ${payment.id}, ${order._id}, ${refund.data.amount}, 'processed') ON CONFLICT DO NOTHING RETURNING _id`;
    if (!stored) return "mismatch";
  }
  await applyCapture(order, payment, sql, confirmed);
  return "applied";
}

async function applyEvent(event: Event, config: CheckoutOptions, sql: TransactionSql): Promise<Disposition> {
  const dispute = event.event.startsWith("payment.dispute.");
  if (!dispute && !paymentEvents.has(event.event)) return "ignored";
  const parsed = gatewayPayment.safeParse(event.payload.payment?.entity);
  if (!parsed.success) return "mismatch";
  const payment = parsed.data;
  if (!payment.order_id) return "ignored";
  const [order] = await sql<PayableOrder[]>`SELECT * FROM orders WHERE gateway_order_id = ${payment.order_id} AND mode = ${config.mode} FOR UPDATE`;
  if (!order) return "ignored";
  if (!paymentMatches(order, payment)) return "mismatch";
  if (dispute) return updateDispute(order, event, payment.id, sql);
  if (event.event === "refund.processed") return updateRefund(order, event, payment, sql);
  if (event.event === "payment.authorized" || event.event === "payment.failed") {
    if (payment.status !== (event.event === "payment.authorized" ? "authorized" : "failed")) return "mismatch";
    await observePayment(order, payment, sql);
    return "applied";
  }

  if (!belongsToOrder(order, payment) || !isCaptured(payment)) return "mismatch";
  if (event.event === "order.paid") {
    const upstream = gatewayOrder.safeParse(event.payload.order?.entity);
    if (!upstream.success || !orderMatches(order, upstream.data) || upstream.data.status !== "paid" ||
      upstream.data.amount_paid !== order.pricing.totalPaise || upstream.data.amount_due !== 0) return "mismatch";
  }
  await applyCapture(order, payment, sql);
  return "applied";
}

export async function handleWebhook(raw: Buffer, signature: string | undefined, eventId: string | undefined, config: CheckoutOptions) {
  if (!validGatewaySignature(raw, signature, config.webhookSecret)) {
    throw new HttpError(400, "INVALID_WEBHOOK_SIGNATURE", "Invalid webhook signature.");
  }
  if (!eventId || !/^[a-zA-Z0-9_-]{1,128}$/.test(eventId)) {
    throw new HttpError(400, "INVALID_WEBHOOK_EVENT", "Missing or invalid webhook event ID.");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.toString("utf8"));
  } catch {
    throw new HttpError(400, "INVALID_WEBHOOK_EVENT", "Invalid webhook payload.");
  }
  const result = eventEnvelope.safeParse(parsed);
  if (!result.success) throw new HttpError(400, "INVALID_WEBHOOK_EVENT", "Invalid webhook payload.");
  const event = result.data;
  const id = `${config.mode}:${eventId}`;

  const disposition = await db().begin(async (sql) => {
    const [claimed] = await sql`INSERT INTO webhook_events (_id, kind, disposition) VALUES (${id}, ${event.event}, 'ignored')
      ON CONFLICT (_id) DO NOTHING RETURNING _id`;
    if (!claimed) return;
    const result = await applyEvent(event, config, sql);
    await sql`UPDATE webhook_events SET disposition = ${result} WHERE _id = ${id}`;
    return result;
  });
  if (disposition === "mismatch") {
    const order = gatewayPayment.safeParse(event.payload.payment?.entity);
    console.error("Razorpay webhook requires review", eventId, order.success ? order.data.order_id : undefined);
  }
}

