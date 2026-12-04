import { randomBytes } from "node:crypto";
import {
  eventServiceFeePaise, hospitalDiscountPercent, serviceDefinition,
  type ServiceKind, type ServicePricing, type ServiceQuote, type ServiceRequest, type ServiceRequestInput,
} from "@tig/contracts";
import type { Sql, TransactionSql } from "postgres";
import { db, newId } from "../../db/database.js";
import { HttpError } from "../../http-error.js";
import type { CheckoutOptions } from "../checkout/razorpay.js";
import type { OfferingRow } from "./catalog.js";

type Mode = CheckoutOptions["mode"];
type Query = Sql | TransactionSql;
type RequestRow = Omit<ServiceRequest, "id" | "createdAt" | "startsAt" | "holdUntil" | "validUntil"> & {
  _id: string; userId: string; mode: Mode; option: string; durationDays: number | null;
  createdAt: Date; startsAt: Date | null; holdUntil: Date | null; validUntil: Date | null;
};

const unavailable = () => new HttpError(404, "REQUEST_NOT_FOUND", "Service request not found.");
const changed = (message: string) => new HttpError(409, "SERVICE_STATE_CHANGED", message);
const indiaDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" });

function requestView(row: RequestRow, staff = false): ServiceRequest {
  const fulfilled = ["active", "completed", "shipped", "return_requested"].includes(row.status);
  return {
    id: row._id, offeringId: row.offeringId, kind: row.kind, title: row.title, status: row.status,
    quantity: row.quantity, basePaise: row.basePaise, createdAt: row.createdAt.toISOString(), details: row.details,
    startsAt: row.startsAt?.toISOString(), holdUntil: row.holdUntil?.toISOString(), validUntil: row.validUntil?.toISOString(),
    quote: row.quote ?? undefined, orderId: row.orderId ?? undefined, code: fulfilled && !staff ? row.code ?? undefined : undefined,
    tracking: row.tracking ?? undefined, partnerUrl: fulfilled ? row.partnerUrl ?? undefined : undefined,
    ...(staff && { customerEmail: row.customerEmail }),
  };
}

function requestRows(sql: Query) {
  return sql`SELECT r.*, o.kind, o.option, o.starts_at, o.duration_days, o.partner_url, ord._id AS order_id, u.email AS customer_email
    FROM service_requests r JOIN service_offerings o ON o._id = r.offering_id
    JOIN users u ON u._id = r.user_id LEFT JOIN orders ord ON ord.service_request_id = r._id`;
}

async function loadRequest(sql: Query, id: string, userId: string | null, mode: Mode, lock = false) {
  const [row] = await sql<RequestRow[]>`${requestRows(sql)}
    WHERE r._id = ${id} AND r.mode = ${mode} ${userId ? sql`AND r.user_id = ${userId}` : sql``}
    ${lock ? sql`FOR UPDATE OF r` : sql``}`;
  if (!row) throw unavailable();
  return row;
}

export async function readRequest(id: string, userId: string, mode: Mode) {
  return requestView(await loadRequest(db(), id, userId, mode));
}

export async function listRequests(userId: string | null, mode: Mode) {
  const sql = db();
  const rows = await sql<RequestRow[]>`${requestRows(sql)} WHERE r.mode = ${mode}
    ${userId ? sql`AND r.user_id = ${userId}` : sql``} ORDER BY r.created_at DESC, r._id DESC LIMIT 100`;
  return rows.map((row) => requestView(row, userId === null));
}

function requestDetails(kind: ServiceKind, input: ServiceRequestInput) {
  const { from, destination, startsOn, endsOn, guests, shippingAddress, consent, quantity } = input;
  if (quantity !== 1 && kind !== "events" && kind !== "product-selling") {
    throw new HttpError(400, "INVALID_QUANTITY", "Select one place or membership for this service.");
  }
  if (["medical-counselling", "healing-and-mental-health", "bank-loans"].includes(kind) && !consent) {
    throw new HttpError(400, "CONSENT_REQUIRED", "Confirm your consent before submitting this request.");
  }
  if (kind === "product-selling") {
    if (!shippingAddress) throw new HttpError(400, "SHIPPING_REQUIRED", "Enter a shipping address.");
    return { shippingAddress };
  }
  if (kind === "travel" || kind === "hotels") {
    const today = indiaDate.format(new Date());
    if (!startsOn || startsOn < today || !guests) throw new HttpError(400, "ITINERARY_REQUIRED", "Enter a current or future date and the number of travellers.");
    if (kind === "travel") {
      if (!from || !destination) throw new HttpError(400, "ITINERARY_REQUIRED", "Enter the pickup point and destination.");
      return { from, destination, startsOn, guests };
    }
    if (!endsOn || endsOn <= startsOn) throw new HttpError(400, "INVALID_STAY", "Check-out must be after check-in.");
    return { startsOn, endsOn, guests };
  }
  return {};
}

export async function createRequest(userId: string, mode: Mode, input: ServiceRequestInput) {
  return db().begin(async (sql) => {
    const [offer] = await sql<OfferingRow[]>`SELECT * FROM service_offerings WHERE _id = ${input.offeringId}
      AND status = 'published' AND (starts_at IS NULL OR starts_at > now()) FOR UPDATE`;
    if (!offer) throw unavailable();
    const details = requestDetails(offer.kind, input);
    if (offer.capacity != null && input.quantity > offer.capacity) throw changed("The requested quantity exceeds this listing’s capacity.");
    await sql`UPDATE service_requests SET status = 'cancelled', updated_at = now() WHERE offering_id = ${offer._id}
      AND user_id = ${userId} AND mode = ${mode} AND status = 'held' AND hold_until <= clock_timestamp()`;
    const id = newId();
    const needsQuote = serviceDefinition(offer.kind).needsQuote;
    const quote = { revision: 1, partnerPaise: 0, feePaise: offer.kind === "events" ? eventServiceFeePaise * input.quantity : 0 };
    const [created] = await sql`INSERT INTO service_requests (_id, user_id, offering_id, mode, quantity, status, title, base_paise,
      details, consent_at, quote)
      VALUES (${id}, ${userId}, ${offer._id}, ${mode}, ${input.quantity}, ${needsQuote ? "requested" : "quoted"}, ${offer.title},
        ${offer.basePaise * input.quantity}, ${sql.json(details)}, ${input.consent ? new Date() : null},
        ${needsQuote ? null : sql.json(quote)}) ON CONFLICT DO NOTHING RETURNING _id`;
    if (!created) throw changed("You already have an open request for this listing. Open My service requests to continue.");
    return requestView(await loadRequest(sql, id, userId, mode));
  });
}

export async function issueQuote(id: string, mode: Mode, input: Omit<ServiceQuote, "revision">) {
  return db().begin(async (sql) => {
    const request = await loadRequest(sql, id, null, mode, true);
    if (!serviceDefinition(request.kind).needsQuote || !["requested", "quoted"].includes(request.status)) {
      throw changed("This request is no longer eligible for a quote.");
    }
    const quote: ServiceQuote = { ...input, revision: (request.quote?.revision ?? 0) + 1 };
    await sql`UPDATE service_requests SET status = 'quoted', quote = ${sql.json(quote)}, updated_at = now() WHERE _id = ${id}`;
    return requestView(await loadRequest(sql, id, null, mode), true);
  });
}

async function lockOffering(sql: TransactionSql, requestId: string, userId?: string, mode?: Mode) {
  const [offer] = await sql<OfferingRow[]>`SELECT o.* FROM service_offerings o JOIN service_requests r ON r.offering_id = o._id
    WHERE r._id = ${requestId} ${userId ? sql`AND r.user_id = ${userId} AND r.mode = ${mode!}` : sql``} FOR UPDATE OF o`;
  if (!offer) throw unavailable();
  return offer;
}

async function promotion(sql: TransactionSql, code: string, request: RequestRow) {
  const [offer] = await sql<{ _id: string; percent: number; maxUses: number }[]>`SELECT _id, percent, max_uses FROM service_offers
    WHERE code = ${code} AND kind = ${request.kind} AND status = 'published' AND expires_at > clock_timestamp() FOR UPDATE`;
  if (!offer) throw changed("This offer code is unavailable for the selected service.");
  const [usage] = await sql<{ total: number; member: number }[]>`SELECT COUNT(*) AS total,
      COUNT(*) FILTER (WHERE r.user_id = ${request.userId}) AS member
    FROM service_requests r LEFT JOIN orders ord ON ord.service_request_id = r._id
    WHERE r.promotion_id = ${offer._id} AND r.mode = ${request.mode}
      AND (ord.paid_at IS NOT NULL OR (r.status = 'held' AND r.hold_until > clock_timestamp()))`;
  if (usage.total >= offer.maxUses || usage.member > 0) throw changed("This offer has reached its redemption limit.");
  return offer;
}

export async function createServiceOrder(id: string, userId: string, mode: Mode, revision: number, code?: string) {
  return db().begin(async (sql) => {
    const offer = await lockOffering(sql, id, userId, mode);
    const request = await loadRequest(sql, id, userId, mode, true);
    const now = new Date();
    if (request.orderId && request.status === "held" && request.holdUntil && request.holdUntil > now) return request.orderId;
    if (request.status !== "quoted" || !request.quote || request.quote.revision !== revision) {
      throw changed("Open the latest quote before checking out.");
    }
    if (offer.status !== "published" || (offer.startsAt && offer.startsAt <= now) ||
      (request.details.startsOn && request.details.startsOn < indiaDate.format(now))) {
      throw changed("The listing or requested date is no longer available.");
    }
    if (offer.capacity != null) {
      const [used] = await sql<{ quantity: number }[]>`SELECT COALESCE(SUM(quantity), 0) AS quantity FROM service_requests
        WHERE offering_id = ${offer._id} AND mode = ${mode}
        AND (status IN ('active', 'completed', 'shipped', 'return_requested')
          OR (status = 'held' AND hold_until > clock_timestamp()))`;
      if (used.quantity + request.quantity > offer.capacity) throw changed("There are not enough places or units available.");
    }
    const applied = code ? await promotion(sql, code, request) : undefined;
    const { partnerPaise, feePaise } = request.quote;
    const discountPaise = Math.floor(request.basePaise * (applied?.percent ?? 0) / 100);
    const pricing: ServicePricing = {
      title: request.title, currency: "INR", basePaise: request.basePaise, partnerPaise, feePaise, discountPaise,
      totalPaise: request.basePaise + partnerPaise + feePaise - discountPaise,
    };
    const orderId = newId();
    await sql`UPDATE service_requests SET status = 'held', promotion_id = ${applied?._id ?? null},
      hold_until = LEAST(clock_timestamp() + interval '15 minutes', COALESCE(${offer.startsAt}::timestamptz, 'infinity'::timestamptz)),
      updated_at = now() WHERE _id = ${id}`;
    await sql`INSERT INTO orders (_id, user_id, service_request_id, kind, mode, pricing, status, payment_status, open)
      VALUES (${orderId}, ${userId}, ${id}, 'service', ${mode}, ${sql.json(pricing)}, 'pending', 'awaiting', false)`;
    return orderId;
  });
}

export async function requireServiceHold(id: string) {
  const [hold] = await db()`SELECT 1 FROM service_requests WHERE _id = ${id} AND status = 'held' AND hold_until > clock_timestamp()`;
  if (!hold) throw changed("The reservation expired or was cancelled. Open a new request before paying.");
}

function expiration(offer: OfferingRow, now: Date) {
  const { days, months } = serviceDefinition(offer.kind).options[offer.option];
  const duration = days ?? (months ? undefined : offer.durationDays);
  if (duration) return new Date(now.getTime() + duration * 86_400_000);
  if (!months) return null;
  const end = new Date(now);
  const day = end.getUTCDate();
  end.setUTCDate(1);
  end.setUTCMonth(end.getUTCMonth() + months);
  const last = new Date(end);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  end.setUTCDate(Math.min(day, last.getUTCDate()));
  return end;
}

export async function settleServiceRequest(sql: TransactionSql, id: string, refunded: boolean) {
  const offer = await lockOffering(sql, id);
  if (refunded) {
    await sql`UPDATE service_requests SET status = 'refunded', updated_at = now() WHERE _id = ${id}`;
    return;
  }
  const now = new Date();
  const code = offer.kind === "events" || offer.kind === "hospitals" ? randomBytes(10).toString("hex").toUpperCase() : null;
  const [active] = await sql`UPDATE service_requests SET status = 'active', valid_until = ${expiration(offer, now)}, code = ${code}, updated_at = now()
    WHERE _id = ${id} AND status = 'held' AND hold_until > clock_timestamp() RETURNING _id`;
  if (active) return;
  const [existing] = await sql<{ status: string }[]>`SELECT status FROM service_requests WHERE _id = ${id}`;
  if (existing && ["active", "shipped", "return_requested", "completed"].includes(existing.status)) return;
  await sql`UPDATE service_requests SET status = 'cancelled', updated_at = now() WHERE _id = ${id} AND status = 'held'`;
  return "refund_pending" as const;
}

export async function cancelServiceRequest(id: string, userId: string | null, mode: Mode) {
  return db().begin(async (sql) => {
    // Capture and cancellation both acquire the order lock before changing the reservation.
    const [order] = await sql<{ _id: string }[]>`SELECT o._id FROM orders o JOIN service_requests r ON r._id = o.service_request_id
      WHERE r._id = ${id} AND r.mode = ${mode} ${userId ? sql`AND r.user_id = ${userId}` : sql``} FOR UPDATE OF o`;
    const request = await loadRequest(sql, id, userId, mode, true);
    if (request.orderId && request.orderId !== order?._id) throw changed("Checkout changed. Refresh before cancelling.");
    if (request.status === "cancelled" || request.status === "refunded") return requestView(request, userId === null);
    if (userId && request.kind === "product-selling" && ["shipped", "completed"].includes(request.status)) {
      await sql`UPDATE service_requests SET status = 'return_requested', updated_at = now() WHERE _id = ${id}`;
      return requestView(await loadRequest(sql, id, userId, mode));
    }
    if ((request.status === "completed" || request.status === "shipped" || request.status === "return_requested") &&
      !(userId === null && request.status === "return_requested")) {
      throw changed("This request is past the cancellation stage.");
    }
    if (userId && request.startsAt && request.startsAt <= new Date() && request.status === "active") {
      throw changed("The event or appointment has started.");
    }
    await sql`UPDATE service_requests SET status = 'cancelled', updated_at = now() WHERE _id = ${id}`;
    if (order) await sql`UPDATE orders SET status = 'refund_pending', refund_request = ${sql.json({
      reason: request.status === "return_requested" ? "Service staff approved the product return." : "The service request was cancelled.",
      requestedAt: new Date().toISOString(),
    })}, updated_at = now() WHERE _id = ${order._id} AND status IN ('fulfilled', 'partially_refunded')`;
    return requestView(await loadRequest(sql, id, userId, mode), userId === null);
  });
}

export async function updateFulfilment(id: string, mode: Mode, action: "complete" | "ship" | "check-in", value?: string) {
  return db().begin(async (sql) => {
    const request = await loadRequest(sql, id, null, mode, true);
    const updated = action === "check-in" && request.kind === "events" && request.status === "active" && request.code === value
      ? "completed" : action === "ship" && request.kind === "product-selling" && request.status === "active" && value
        ? "shipped" : action === "complete" && request.kind !== "events" && request.kind !== "hospitals" &&
          (request.kind === "product-selling" ? request.status === "shipped" : request.status === "active") ? "completed" : undefined;
    if (!updated) throw changed("The status or confirmation code does not allow this action.");
    await sql`UPDATE service_requests SET status = ${updated}, tracking = COALESCE(${action === "ship" ? value ?? null : null}, tracking),
      updated_at = now() WHERE _id = ${id}`;
    return requestView(await loadRequest(sql, id, null, mode), true);
  });
}

export async function checkInTicket(code: string, mode: Mode) {
  const [ticket] = await db()<{ _id: string }[]>`SELECT r._id FROM service_requests r JOIN service_offerings o ON o._id = r.offering_id
    WHERE r.code = ${code} AND r.mode = ${mode} AND o.kind = 'events'`;
  if (!ticket) throw unavailable();
  return updateFulfilment(ticket._id, mode, "check-in", code);
}

export async function recordAttendance(id: string, mode: Mode, actorId: string, sessionId: string) {
  const [attendance] = await db()`INSERT INTO service_attendance (session_id, request_id, recorded_by)
    SELECT s._id, r._id, ${actorId} FROM service_requests r JOIN service_sessions s ON s.offering_id = r.offering_id
    JOIN orders o ON o.service_request_id = r._id WHERE r._id = ${id} AND r.mode = ${mode} AND s._id = ${sessionId}
      AND r.status IN ('active', 'completed') AND s.starts_at BETWEEN o.paid_at AND r.valid_until AND s.starts_at <= now()
    ON CONFLICT (session_id, request_id) DO UPDATE SET recorded_at = service_attendance.recorded_at RETURNING session_id`;
  if (!attendance) throw changed("The session is outside the paid enrollment period or has not started.");
}

export async function recordHospitalBenefit(id: string, mode: Mode, actorId: string, code: string, reference: string, eligiblePaise: number) {
  return db().begin(async (sql) => {
    const request = await loadRequest(sql, id, null, mode, true);
    if (request.kind !== "hospitals" || request.status !== "active" || request.code !== code ||
      !request.validUntil || request.validUntil <= new Date()) throw changed("No active hospital membership matches this code.");
    const discountPaise = Math.floor(eligiblePaise * hospitalDiscountPercent / 100);
    const [row] = await sql`INSERT INTO service_redemptions (_id, request_id, recorded_by, reference, eligible_paise, discount_paise)
      VALUES (${newId()}, ${id}, ${actorId}, ${reference}, ${eligiblePaise}, ${discountPaise}) ON CONFLICT DO NOTHING RETURNING _id`;
    if (!row) throw changed("This treatment reference already received the benefit.");
    return { discountPaise };
  });
}
