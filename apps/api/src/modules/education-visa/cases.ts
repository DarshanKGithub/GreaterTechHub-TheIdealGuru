import type { PaymentMode, StaffVisaCase, VisaCaseStatus, VisaOffering, VisaOfferingDraft } from "@tig/contracts";
import type { TransactionSql } from "postgres";
import { db, newId } from "../../db/database.js";
import { HttpError } from "../../http-error.js";
import type { VisaOrderRecord } from "../checkout/models.js";

export const missingVisaCase = () => new HttpError(404, "VISA_CASE_NOT_FOUND", "Education visa case not found.");
const missingOffer = () => new HttpError(404, "VISA_OFFERING_NOT_FOUND", "Education visa offering not found.");
const paymentUnavailable = () => new HttpError(409, "VISA_QUOTE_UNAVAILABLE", "This quote cannot be paid. Check the current quote or request a replacement.");

export async function visaOfferings(admin = false, id?: string) {
  return db()<VisaOffering[]>`SELECT _id AS id, country, title, description, checklist, status FROM education_visa_offerings
    WHERE (${admin} OR status = 'published') AND (${id ?? null}::text IS NULL OR _id = ${id ?? null}) ORDER BY country, title, _id LIMIT 100`;
}

export async function visaOffering(id: string, admin = false) {
  const [offering] = await visaOfferings(admin, id);
  if (!offering) throw missingOffer();
  return offering;
}

export async function saveVisaOffering(input: VisaOfferingDraft, id?: string) {
  const sql = db();
  if (id) {
    const [updated] = await sql`UPDATE education_visa_offerings SET country = ${input.country}, title = ${input.title},
      description = ${input.description}, checklist = ${sql.json(input.checklist)} WHERE _id = ${id} RETURNING _id`;
    if (!updated) throw missingOffer();
  } else {
    id = newId();
    await sql`INSERT INTO education_visa_offerings (_id, country, title, description, checklist)
      VALUES (${id}, ${input.country}, ${input.title}, ${input.description}, ${sql.json(input.checklist)})`;
  }
  return visaOffering(id, true);
}

export async function publishVisaOffering(id: string, status: "published" | "archived") {
  const [updated] = await db()`UPDATE education_visa_offerings SET status = ${status} WHERE _id = ${id} RETURNING _id`;
  if (!updated) throw missingOffer();
  return visaOffering(id, true);
}

export function visaEvent(sql: TransactionSql, id: string, status: VisaCaseStatus, actor?: string, note?: string) {
  return sql`INSERT INTO education_visa_events (case_id, status, actor_id, note) VALUES (${id}, ${status}, ${actor ?? null}, ${note ?? null})`;
}

export async function visaCases(userId: string | null, mode: PaymentMode, id?: string) {
  const sql = db();
  const own = userId ? sql`c.user_id = ${userId}` : sql`c.mode = ${mode}`;
  const rows = await sql<StaffVisaCase[]>`
    SELECT c._id AS id, c.offering_id, c.title, c.country, c.status, c.created_at,
      CASE WHEN q._id IS NOT NULL THEN jsonb_strip_nulls(jsonb_build_object('id', q._id, 'amountPaise', q.amount_paise,
        'expiresAt', q.expires_at, 'note', q.note, 'orderId', o._id, 'expired', q.expires_at <= statement_timestamp())) END AS quote,
      COALESCE(c.mode = ${mode} AND c.status = 'quoted' AND f.status = 'published' AND q.expires_at > statement_timestamp(), false) AS can_accept_quote,
      c.mode = ${mode} AND c.status = 'active' AS can_upload,
      c.mode = ${mode} AND c.status IN ('requested', 'quoted', 'active', 'submitted') AS can_cancel,
      (SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', i._id, 'label', i.label, 'required', i.required, 'status', i.status,
        'reviewNote', i.review_note, 'document', CASE WHEN i.storage_key IS NOT NULL THEN jsonb_build_object('type', i.media_type,
          'size', i.size, 'uploadedAt', i.uploaded_at, 'version', encode(sha256(convert_to(i.storage_key, 'UTF8')), 'hex')) END))
          ORDER BY i.position) FROM education_visa_items i WHERE i.case_id = c._id) AS checklist,
      (SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('status', e.status, 'at', e.created_at, 'note', e.note)) ORDER BY e.sequence)
        FROM education_visa_events e WHERE e.case_id = c._id) AS history,
      (SELECT COALESCE(jsonb_agg(jsonb_build_object('orderId', p._id, 'quoteId', qh._id, 'amountPaise', qh.amount_paise,
        'status', p.status, 'paymentStatus', p.payment_status) ORDER BY p.created_at DESC, p._id DESC), '[]'::jsonb)
        FROM education_visa_quotes qh JOIN orders p ON p.education_visa_quote_id = qh._id WHERE qh.case_id = c._id) AS payments
      ${userId ? sql`` : sql`, u.name AS applicant_name, u.email AS applicant_email`}
    FROM education_visa_cases c JOIN users u ON u._id = c.user_id JOIN education_visa_offerings f ON f._id = c.offering_id
      LEFT JOIN education_visa_quotes q ON q._id = c.current_quote_id LEFT JOIN orders o ON o.education_visa_quote_id = q._id
    WHERE ${own} ${id ? sql`AND c._id = ${id}` : sql``} ORDER BY c.updated_at DESC, c._id DESC LIMIT 100`;
  return rows.map(({ quote, ...row }) => ({ ...row, quote: quote ?? undefined }));
}

export async function visaCase(userId: string | null, mode: PaymentMode, id: string) {
  const [record] = await visaCases(userId, mode, id);
  if (!record) throw missingVisaCase();
  return record;
}

export async function startVisaCase(userId: string, offeringId: string, mode: PaymentMode) {
  const caseId = await db().begin(async (sql) => {
    const [offering] = await sql<VisaOffering[]>`SELECT country, title, checklist FROM education_visa_offerings
      WHERE _id = ${offeringId} AND status = 'published' FOR SHARE`;
    if (!offering) throw missingOffer();
    const [saved] = await sql<{ _id: string }[]>`INSERT INTO education_visa_cases (_id, user_id, offering_id, title, country, mode)
      VALUES (${newId()}, ${userId}, ${offeringId}, ${offering.title}, ${offering.country}, ${mode})
      ON CONFLICT (user_id, offering_id, mode) WHERE status NOT IN ('cancelled', 'refunded') DO NOTHING RETURNING _id`;
    if (!saved) {
      const [existing] = await sql<{ _id: string }[]>`SELECT _id FROM education_visa_cases WHERE user_id = ${userId}
        AND offering_id = ${offeringId} AND mode = ${mode} AND status NOT IN ('cancelled', 'refunded')`;
      if (!existing) throw new HttpError(409, "VISA_CASE_CHANGED", "Your previous case changed. Try again.");
      return existing._id;
    }
    await sql`INSERT INTO education_visa_items ${sql(offering.checklist.map(({ label, required }, position) => ({
      _id: newId(), case_id: saved._id, position, label, required,
    })))}`;
    await visaEvent(sql, saved._id, "requested", userId);
    return saved._id;
  });
  return visaCase(userId, mode, caseId);
}

export async function lockVisaCase(sql: TransactionSql, id: string, mode: PaymentMode, owner?: string) {
  const [record] = await sql<{ status: VisaCaseStatus; userId: string; offeringId: string; currentQuoteId: string | null; title: string }[]>`
    SELECT status, user_id, offering_id, current_quote_id, title FROM education_visa_cases WHERE _id = ${id} AND mode = ${mode}
      ${owner ? sql`AND user_id = ${owner}` : sql``} FOR UPDATE`;
  if (!record) throw missingVisaCase();
  return record;
}

export async function quoteVisaCase(id: string, mode: PaymentMode, actor: string, input: { amountPaise: number; expiresAt: string; note?: string }) {
  await db().begin(async (sql) => {
    const record = await lockVisaCase(sql, id, mode);
    const [offer] = await sql`SELECT _id FROM education_visa_offerings WHERE _id = ${record.offeringId} AND status = 'published' FOR SHARE`;
    const [accepted] = await sql`SELECT q._id FROM education_visa_quotes q JOIN orders o ON o.education_visa_quote_id = q._id
      WHERE q._id = ${record.currentQuoteId} AND q.expires_at > clock_timestamp()`;
    if (!offer || accepted || !["requested", "quoted"].includes(record.status)) {
      throw new HttpError(409, "VISA_QUOTE_LOCKED", "The case cannot receive a new quote. A quote accepted for payment stays open until it expires.");
    }
    const quoteId = newId();
    const [saved] = await sql`INSERT INTO education_visa_quotes (_id, case_id, user_id, actor_id, amount_paise, expires_at, note)
      SELECT ${quoteId}, ${id}, ${record.userId}, ${actor}, ${input.amountPaise}, ${input.expiresAt}::timestamptz, ${input.note ?? null}
      WHERE ${input.expiresAt}::timestamptz > clock_timestamp() RETURNING _id`;
    if (!saved) throw new HttpError(400, "VISA_INVALID_EXPIRY", "Choose a future quote expiry.");
    await sql`UPDATE education_visa_cases SET current_quote_id = ${quoteId}, status = 'quoted', updated_at = now() WHERE _id = ${id}`;
    await visaEvent(sql, id, "quoted", actor, input.note);
  });
  return visaCase(null, mode, id);
}

export async function acceptVisaQuote(userId: string, caseId: string, quoteId: string, mode: PaymentMode) {
  return db().begin(async (sql) => {
    const record = await lockVisaCase(sql, caseId, mode, userId);
    if (record.status !== "quoted" || record.currentQuoteId !== quoteId) throw paymentUnavailable();
    const [quote] = await sql<{ amountPaise: number }[]>`SELECT q.amount_paise FROM education_visa_quotes q
      JOIN education_visa_offerings f ON f._id = ${record.offeringId}
      WHERE q._id = ${quoteId} AND q.expires_at > clock_timestamp() AND f.status = 'published' FOR SHARE OF f`;
    if (!quote) throw paymentUnavailable();
    const [existing] = await sql<VisaOrderRecord[]>`SELECT * FROM orders WHERE education_visa_quote_id = ${quoteId}`;
    if (existing) return existing;
    const pricing = { title: record.title, totalPaise: quote.amountPaise, currency: "INR" };
    const [order] = await sql<VisaOrderRecord[]>`INSERT INTO orders (_id, user_id, kind, education_visa_quote_id, mode, pricing, status, payment_status, open)
      VALUES (${newId()}, ${userId}, 'education_visa', ${quoteId}, ${mode}, ${sql.json(pricing)}, 'pending', 'awaiting', false) RETURNING *`;
    return order;
  });
}

export async function ownedVisaOrder(userId: string, id: string) {
  const [order] = await db()<VisaOrderRecord[]>`SELECT * FROM orders WHERE _id = ${id} AND kind = 'education_visa' AND user_id = ${userId}`;
  if (!order) throw new HttpError(404, "ORDER_NOT_FOUND", "Education visa order not found.");
  return order;
}

export async function visaPaymentDetails(quoteId: string) {
  const [details] = await db()<{ caseId: string; canPay: boolean }[]>`SELECT c._id AS case_id,
      c.status = 'quoted' AND c.current_quote_id = q._id AND q.expires_at > clock_timestamp() AND f.status = 'published' AS can_pay
    FROM education_visa_quotes q JOIN education_visa_cases c ON c._id = q.case_id JOIN education_visa_offerings f ON f._id = c.offering_id
    WHERE q._id = ${quoteId}`;
  return details;
}

export async function requireVisaPayment(quoteId: string) {
  if (!(await visaPaymentDetails(quoteId)).canPay) throw paymentUnavailable();
}

export async function settleVisaCase(sql: TransactionSql, quoteId: string, refunded: boolean) {
  const [record] = await sql<{ id: string; status: VisaCaseStatus; current: boolean; valid: boolean }[]>`
    SELECT c._id AS id, c.status, c.current_quote_id = q._id AS current, q.expires_at > clock_timestamp() AS valid
    FROM education_visa_quotes q JOIN education_visa_cases c ON c._id = q.case_id WHERE q._id = ${quoteId} FOR UPDATE OF c`;
  if (refunded) {
    if (record.current && ["active", "submitted", "decided", "cancelled"].includes(record.status)) {
      await sql`UPDATE education_visa_cases SET status = 'refunded', updated_at = now() WHERE _id = ${record.id}`;
      await visaEvent(sql, record.id, "refunded");
    }
    return "fulfilled";
  }
  if (!record.current || record.status === "cancelled" || (record.status === "quoted" && !record.valid)) return "refund_pending";
  if (record.status === "quoted") {
    await sql`UPDATE education_visa_cases SET status = 'active', updated_at = now() WHERE _id = ${record.id}`;
    await visaEvent(sql, record.id, "active");
  }
  return "fulfilled";
}

export async function cancelVisaCase(userId: string, id: string, mode: PaymentMode) {
  const cancel = () => db().begin(async (sql) => {
    const orders = await sql<{ _id: string; educationVisaQuoteId: string }[]>`SELECT o._id, o.education_visa_quote_id
      FROM orders o JOIN education_visa_quotes q ON q._id = o.education_visa_quote_id
      WHERE q.case_id = ${id} AND o.user_id = ${userId} ORDER BY o._id FOR UPDATE OF o`;
    const record = await lockVisaCase(sql, id, mode, userId);
    if (record.status === "cancelled") return true;
    if (!["requested", "quoted", "active", "submitted"].includes(record.status)) {
      throw new HttpError(409, "VISA_CANCEL_UNAVAILABLE", "This visa case can no longer be cancelled.");
    }
    const order = orders.find(({ educationVisaQuoteId }) => educationVisaQuoteId === record.currentQuoteId);
    if (!order && (record.status === "active" || record.status === "submitted")) return false;
    await sql`UPDATE education_visa_cases SET status = 'cancelled', updated_at = now() WHERE _id = ${id}`;
    await visaEvent(sql, id, "cancelled", userId);
    if (order) await sql`UPDATE orders SET status = 'refund_pending', updated_at = now(),
      refund_request = COALESCE(refund_request, ${sql.json({ reason: "Education visa case cancelled by customer.", requestedAt: new Date().toISOString() })})
      WHERE _id = ${order._id} AND status IN ('fulfilled', 'partially_refunded')`;
    return true;
  });
  if (!(await cancel()) && !(await cancel())) throw new HttpError(409, "VISA_CASE_CHANGED", "The case changed. Try again.");
  return visaCase(userId, mode, id);
}

export async function updateVisaStatus(id: string, mode: PaymentMode, actor: string, status: "submitted" | "decided", note?: string) {
  await db().begin(async (sql) => {
    const record = await lockVisaCase(sql, id, mode);
    if (record.status === status) return;
    if (record.status !== (status === "submitted" ? "active" : "submitted")) {
      throw new HttpError(409, "VISA_STATUS_UNAVAILABLE", "Record visa milestones in order.");
    }
    if (status === "submitted") {
      const [outstanding] = await sql`SELECT _id FROM education_visa_items WHERE case_id = ${id} AND required AND status <> 'accepted' LIMIT 1`;
      if (outstanding) throw new HttpError(409, "VISA_DOCUMENTS_INCOMPLETE", "Approve all required documents before recording submission.");
    }
    await sql`UPDATE education_visa_cases SET status = ${status}, updated_at = now() WHERE _id = ${id}`;
    await visaEvent(sql, id, status, actor, note);
  });
  return visaCase(null, mode, id);
}
