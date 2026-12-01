import type { PaymentMode, StudyAbroadCase, StudyAbroadCaseEvent, StudyService,
  StudyAbroadCaseStatus, StudyAbroadOfferingDraft, StudyAbroadStaffCase } from "@tig/contracts";
import type { TransactionSql } from "postgres";
import { db, newId } from "../../db/database.js";
import { HttpError } from "../../http-error.js";
import type { StudyAbroadOrderRecord } from "../checkout/models.js";
import { studyFee } from "./catalog.js";

export const missingStudyCase = () => new HttpError(404, "STUDY_ABROAD_CASE_NOT_FOUND", "Admission case not found.");
export type StudyCaseStaffAccess = { kind: "manager"; userId: string } | { kind: "admin" };
export type StudyCaseAccess = { kind: "student"; userId: string } | StudyCaseStaffAccess;

export function appendStudyEvent(sql: TransactionSql, caseId: string, event: StudyAbroadCaseEvent["event"], actor?: string, note?: string) {
  return sql`INSERT INTO study_abroad_events (case_id, event, actor_id, note) VALUES (${caseId}, ${event}, ${actor ?? null}, ${note ?? null})`;
}

async function readCases(access: StudyCaseAccess, mode: PaymentMode, service: StudyService, id?: string) {
  const sql = db();
  const conditions = access.kind === "student" ? sql`c.user_id = ${access.userId}`
    : access.kind === "manager" ? sql`c.mode = ${mode} AND c.manager_id = ${access.userId}` : sql`c.mode = ${mode}`;
  const rows = await sql<(Omit<StudyAbroadStaffCase, "manager"> & { manager: StudyAbroadCase["manager"] | null })[]>`
    SELECT c._id AS id, c.offering_id, o._id AS order_id, c.university, c.country, c.program, c.status, c.milestone, c.created_at,
      CASE WHEN m._id IS NOT NULL THEN jsonb_build_object('id', m._id, 'name', m.name) END AS manager,
      c.mode = ${mode} AND c.status = 'awaiting_payment' AND f.status = 'published' AND (f.deadline IS NULL OR f.deadline > now()) AS can_pay,
      CASE WHEN c.mode = ${mode} AND c.status IN ('active', 'completed') THEN c.admission ELSE c.admission - 'guidance' END AS admission,
      c.mode = ${mode} AND c.status = 'active' AND c.milestone = 'preparing_documents' AS can_update_checklist,
      (SELECT COALESCE(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', d._id, 'label', d.label, 'required', d.required,
        'status', d.status, 'reviewNote', d.review_note)) ORDER BY d.position), '[]'::jsonb)
        FROM study_abroad_checklist d WHERE d.case_id = c._id) AS checklist,
      (SELECT COALESCE(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('event', e.event, 'at', e.created_at, 'note', e.note))
        ORDER BY e.sequence), '[]'::jsonb) FROM study_abroad_events e WHERE e.case_id = c._id) AS history
      ${access.kind === "student" ? sql`` : sql`, u.name AS student_name, u.email AS student_email`}
    FROM study_abroad_cases c JOIN users u ON u._id = c.user_id LEFT JOIN users m ON m._id = c.manager_id
      JOIN study_abroad_offerings f ON f._id = c.offering_id JOIN orders o ON o.study_abroad_case_id = c._id
    WHERE f.service = ${service} AND ${conditions} ${id ? sql`AND c._id = ${id}` : sql``}
    ORDER BY c.updated_at DESC, c._id DESC LIMIT 100`;
  return rows.map(({ manager, admission, ...row }) => ({ ...row, manager: manager ?? undefined, admission: admission ?? undefined }));
}

export const myStudyCases = (userId: string, mode: PaymentMode, service: StudyService): Promise<StudyAbroadCase[]> =>
  readCases({ kind: "student", userId }, mode, service);
export const staffStudyCases = (access: StudyCaseStaffAccess, mode: PaymentMode, service: StudyService) => readCases(access, mode, service);

export async function readStudyCase(access: StudyCaseAccess, mode: PaymentMode, id: string, service: StudyService) {
  const [record] = await readCases(access, mode, service, id);
  if (!record) throw missingStudyCase();
  return record;
}

export async function requestStudyAbroad(userId: string, offeringId: string, mode: PaymentMode, service: StudyService): Promise<StudyAbroadCase> {
  const caseId = await db().begin(async (sql) => {
    const [offering] = await sql<(StudyAbroadOfferingDraft & { open: boolean })[]>`SELECT university, country, program, checklist,
      admission, (deadline IS NULL OR deadline > now()) AS open
      FROM study_abroad_offerings WHERE _id = ${offeringId} AND service = ${service} AND status = 'published' FOR SHARE`;
    if (!offering) throw new HttpError(404, "STUDY_ABROAD_OFFERING_NOT_FOUND", "Admission offering not found.");
    if (!offering.open) throw new HttpError(409, "STUDY_DEADLINE_PASSED", "The application deadline for this offering has passed.");
    const [saved] = await sql<{ _id: string }[]>`INSERT INTO study_abroad_cases (_id, user_id, offering_id, university, country, program, mode, admission)
      VALUES (${newId()}, ${userId}, ${offeringId}, ${offering.university}, ${offering.country}, ${offering.program}, ${mode},
        ${offering.admission ? sql.json(offering.admission) : null})
      ON CONFLICT (user_id, offering_id, mode) WHERE status NOT IN ('cancelled', 'refunded') DO NOTHING RETURNING _id`;
    if (!saved) {
      const [existing] = await sql<{ _id: string }[]>`SELECT _id FROM study_abroad_cases WHERE user_id = ${userId}
        AND offering_id = ${offeringId} AND mode = ${mode} AND status NOT IN ('cancelled', 'refunded')`;
      if (!existing) throw new HttpError(409, "STUDY_ABROAD_CASE_CHANGED", "Your prior case changed. Try creating a new case again.");
      return existing._id;
    }
    const pricing = { title: `${offering.university} · ${offering.program}`, totalPaise: studyFee(service), currency: "INR" };
    await sql`INSERT INTO orders (_id, user_id, kind, study_abroad_case_id, mode, pricing, status, payment_status, open)
      VALUES (${newId()}, ${userId}, 'study_abroad', ${saved._id}, ${mode}, ${sql.json(pricing)}, 'pending', 'awaiting', false)`;
    await sql`INSERT INTO study_abroad_checklist ${sql(offering.checklist.map(({ label, required }, position) => ({
      _id: newId(), case_id: saved._id, label, required, position,
    })))}`;
    await appendStudyEvent(sql, saved._id, "requested", userId);
    return saved._id;
  });
  return readStudyCase({ kind: "student", userId }, mode, caseId, service);
}

export async function ownedStudyAbroadOrder(userId: string, orderId: string, service: StudyService) {
  const [order] = await db()<StudyAbroadOrderRecord[]>`SELECT o.*
    FROM orders o JOIN study_abroad_cases c ON c._id = o.study_abroad_case_id JOIN study_abroad_offerings f ON f._id = c.offering_id
    WHERE o._id = ${orderId} AND o.user_id = ${userId} AND o.kind = 'study_abroad' AND f.service = ${service}`;
  if (!order) throw new HttpError(404, "ORDER_NOT_FOUND", "Admission order not found.");
  return order;
}

export async function requireStudyAbroadPayment(id: string) {
  const [eligible] = await db()`SELECT c._id FROM study_abroad_cases c JOIN study_abroad_offerings f ON f._id = c.offering_id
    WHERE c._id = ${id} AND c.status = 'awaiting_payment' AND f.status = 'published' AND (f.deadline IS NULL OR f.deadline > now())`;
  if (!eligible) throw new HttpError(409, "STUDY_ABROAD_PAYMENT_UNAVAILABLE", "This case is no longer accepting payment.");
}

export async function settleStudyAbroad(sql: TransactionSql, id: string, refunded: boolean) {
  const [current] = await sql<{ status: StudyAbroadCaseStatus }[]>`SELECT status FROM study_abroad_cases WHERE _id = ${id} FOR UPDATE`;
  if (refunded && current.status !== "refunded") {
    await sql`UPDATE study_abroad_cases SET status = 'refunded', updated_at = now() WHERE _id = ${id}`;
    await appendStudyEvent(sql, id, "refunded");
  } else if (!refunded && current.status === "awaiting_payment") {
    await sql`UPDATE study_abroad_cases SET status = 'active', updated_at = now() WHERE _id = ${id}`;
    await appendStudyEvent(sql, id, "payment_confirmed");
  }
  return !refunded && current.status === "cancelled" ? "refund_pending" : "fulfilled";
}

export async function cancelStudyAbroad(userId: string, id: string, mode: PaymentMode, service: StudyService): Promise<StudyAbroadCase> {
  await db().begin(async (sql) => {
    const [order] = await sql<{ _id: string }[]>`SELECT o._id FROM orders o JOIN study_abroad_cases c ON c._id = o.study_abroad_case_id
      JOIN study_abroad_offerings f ON f._id = c.offering_id WHERE c._id = ${id} AND f.service = ${service}
      AND o.user_id = ${userId} AND o.mode = ${mode} FOR UPDATE OF o`;
    if (!order) throw missingStudyCase();
    const [current] = await sql<{ status: StudyAbroadCaseStatus }[]>`SELECT status FROM study_abroad_cases WHERE _id = ${id} FOR UPDATE`;
    if (current.status === "cancelled") return;
    if (current.status !== "awaiting_payment" && current.status !== "active") {
      throw new HttpError(409, "STUDY_ABROAD_CANCELLATION_UNAVAILABLE", "This case can no longer be cancelled.");
    }
    await sql`UPDATE study_abroad_cases SET status = 'cancelled', updated_at = now() WHERE _id = ${id}`;
    await appendStudyEvent(sql, id, "cancelled", userId);
    await sql`UPDATE orders SET status = 'refund_pending', updated_at = now(),
      refund_request = COALESCE(refund_request, ${sql.json({ reason: "Admission case cancelled by customer.", requestedAt: new Date().toISOString() })})
      WHERE _id = ${order._id} AND status IN ('fulfilled', 'partially_refunded')`;
  });
  return readStudyCase({ kind: "student", userId }, mode, id, service);
}
