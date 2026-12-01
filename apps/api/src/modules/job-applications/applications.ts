import { jobApplicationTransitions, jobResumeConsentVersion, type JobApplication, type JobApplicationStatus,
  type PaymentMode, type ResumeDraft, type StaffJobApplication } from "@tig/contracts";
import type { TransactionSql } from "postgres";
import { db, newId } from "../../db/database.js";
import { HttpError } from "../../http-error.js";
import type { JobPackageOrderRecord } from "../checkout/models.js";
import { missingJobOrder, packageUse } from "./packages.js";

const missing = () => new HttpError(404, "JOB_APPLICATION_NOT_FOUND", "Job application not found.");
const companyKey = (value: string) => value.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase();
const duplicate = () => new HttpError(409, "DUPLICATE_JOB_APPLICATION", "You already have an application for this company on this package or for this company and role.");

async function readApplications(userId: string | null, mode: PaymentMode, id?: string) {
  const sql = db();
  const staff = userId === null;
  return sql<StaffJobApplication[]>`
    SELECT a._id AS id, a.order_id, a.company, a.role, a.resume_title, a.status, a.created_at, a.updated_at,
      a.consent_revoked_at IS NULL AS consent_active,
      (SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('status', e.status, 'at', e.created_at, 'note', e.note))
        ORDER BY e.sequence) FROM job_application_events e WHERE e.application_id = a._id) AS history
      ${staff ? sql`, u.name AS applicant_name, u.email AS applicant_email` : sql``}
    FROM job_applications a JOIN orders o ON o._id = a.order_id JOIN users u ON u._id = a.user_id
    WHERE (${userId}::text IS NULL OR a.user_id = ${userId}) AND (${id ?? null}::text IS NULL OR a._id = ${id ?? null})
      AND (NOT ${staff} OR o.mode = ${mode})
    ORDER BY a.updated_at DESC, a._id DESC LIMIT 100`;
}

export const myJobApplications = (userId: string, mode: PaymentMode): Promise<JobApplication[]> => readApplications(userId, mode);
export const staffJobApplications = (mode: PaymentMode) => readApplications(null, mode);

export async function jobApplication(userId: string | null, mode: PaymentMode, id: string) {
  const [application] = await readApplications(userId, mode, id);
  if (!application) throw missing();
  return application;
}

function recordEvent(sql: TransactionSql, id: string, actor: string, status: JobApplicationStatus, note?: string) {
  return sql`INSERT INTO job_application_events (application_id, actor_id, status, note)
    VALUES (${id}, ${actor}, ${status}, ${note ?? null})`;
}

export async function submitJobApplication(userId: string, mode: PaymentMode, input: {
  orderId: string; resumeId: string; resumeRevision: number; company: string; role: string;
}) {
  const id = await db().begin(async (sql) => {
    const [order] = await sql<JobPackageOrderRecord[]>`SELECT * FROM orders WHERE _id = ${input.orderId}
      AND kind = 'job_package' AND user_id = ${userId} FOR UPDATE`;
    if (!order) throw missingJobOrder();
    const { active, used } = await packageUse(sql, order._id, mode);
    if (!active) throw new HttpError(409, "JOB_PACKAGE_INACTIVE", "Choose a paid, unexpired application package.");

    const company = companyKey(input.company);
    const role = companyKey(input.role);
    const [prior] = await sql`SELECT _id FROM job_applications WHERE user_id = ${userId} AND company_key = ${company}
      AND ((order_id = ${order._id} AND (status NOT IN ('rejected', 'withdrawn') OR sent_at IS NOT NULL))
        OR (role_key = ${role} AND status IN ('submitted', 'reviewing', 'sent', 'accepted')))`;
    if (prior) throw duplicate();
    if (order.pricing.credits !== null && used >= order.pricing.credits) {
      throw new HttpError(409, "JOB_PACKAGE_EXHAUSTED", "This package has no application credits left.");
    }
    const [resume] = await sql<(ResumeDraft & { revision: number })[]>`
      SELECT title, template, sections, revision FROM resumes WHERE _id = ${input.resumeId} AND user_id = ${userId}`;
    if (!resume) throw new HttpError(404, "RESUME_NOT_FOUND", "Resume not found.");
    const { revision, ...snapshot } = resume;
    if (revision !== input.resumeRevision) throw new HttpError(409, "RESUME_CHANGED", "The resume changed. Select it again before submitting.");
    const [submitted] = await sql<{ _id: string }[]>`
      INSERT INTO job_applications (_id, order_id, user_id, company, company_key, role, role_key, resume_title, resume_revision, resume_snapshot, consent_version)
      VALUES (${newId()}, ${order._id}, ${userId}, ${input.company}, ${company}, ${input.role}, ${role}, ${resume.title}, ${revision},
        ${sql.json(snapshot)}, ${jobResumeConsentVersion}) ON CONFLICT DO NOTHING RETURNING _id`;
    if (!submitted) throw duplicate();
    await recordEvent(sql, submitted._id, userId, "submitted");
    return submitted._id;
  });
  return jobApplication(userId, mode, id);
}

async function lockApplication(sql: TransactionSql, id: string, owner: string | null, mode: PaymentMode) {
  const [order] = await sql<{ status: string }[]>`
    SELECT o.status FROM orders o JOIN job_applications a ON a.order_id = o._id
    WHERE a._id = ${id} AND ((${owner}::text IS NULL AND o.mode = ${mode}) OR a.user_id = ${owner}) FOR UPDATE OF o`;
  if (!order) throw missing();
  const [application] = await sql<{ status: JobApplicationStatus; consentRevokedAt: Date | null; sentAt: Date | null }[]>`
    SELECT status, consent_revoked_at, sent_at FROM job_applications WHERE _id = ${id} FOR UPDATE`;
  return { ...application, paid: order.status === "fulfilled" || order.status === "partially_refunded" };
}

export async function updateJobApplication(id: string, actor: string, mode: PaymentMode, status: JobApplicationStatus, note?: string) {
  await db().begin(async (sql) => {
    const current = await lockApplication(sql, id, null, mode);
    if (current.status === status) return;
    const next = jobApplicationTransitions[current.status];
    if (!next.includes(status) || (status === "sent" && (current.consentRevokedAt || !current.paid))) {
      throw new HttpError(409, "INVALID_JOB_STATUS", "This application cannot move to the requested status.");
    }
    const revoke = status === "rejected" && !current.sentAt;
    await sql`UPDATE job_applications SET status = ${status}, updated_at = now(),
      sent_at = CASE WHEN ${status} = 'sent' THEN now() ELSE sent_at END,
      resume_snapshot = CASE WHEN ${revoke} THEN NULL ELSE resume_snapshot END,
      consent_revoked_at = CASE WHEN ${revoke} THEN now() ELSE consent_revoked_at END WHERE _id = ${id}`;
    await recordEvent(sql, id, actor, status, note);
  });
  return jobApplication(null, mode, id);
}

export async function withdrawJobApplication(id: string, userId: string, mode: PaymentMode) {
  await db().begin(async (sql) => {
    const current = await lockApplication(sql, id, userId, mode);
    if (current.consentRevokedAt) return;
    const closed = current.status === "accepted" || current.status === "rejected";
    const status = closed ? current.status : "withdrawn";
    await sql`UPDATE job_applications SET status = ${status}, updated_at = now(), resume_snapshot = NULL, consent_revoked_at = now()
      WHERE _id = ${id}`;
    await recordEvent(sql, id, userId, status, closed ? "Resume sharing revoked." : "Applicant withdrew and revoked resume sharing.");
  });
  return jobApplication(userId, mode, id);
}

export async function revokeRefundedJobResumes(sql: TransactionSql, orderId: string) {
  const rows = await sql<{ _id: string; status: JobApplicationStatus }[]>`
    UPDATE job_applications SET status = CASE WHEN status IN ('submitted', 'reviewing') THEN 'withdrawn' ELSE status END,
      updated_at = now(), resume_snapshot = NULL, consent_revoked_at = now()
    WHERE order_id = ${orderId} AND consent_revoked_at IS NULL RETURNING _id, status`;
  if (rows.length) {
    await sql`INSERT INTO job_application_events ${sql(rows.map((row) => ({
      application_id: row._id, status: row.status, note: "Package refunded and resume sharing revoked.",
    })))}`;
  }
}

export async function consentedJobResume(id: string, mode: PaymentMode) {
  const [row] = await db()<{ resumeSnapshot: ResumeDraft }[]>`
    SELECT a.resume_snapshot FROM job_applications a JOIN orders o ON o._id = a.order_id
    WHERE a._id = ${id} AND o.mode = ${mode} AND o.status IN ('fulfilled', 'partially_refunded')
      AND a.consent_revoked_at IS NULL AND a.consent_version = ${jobResumeConsentVersion}`;
  if (!row) throw new HttpError(404, "JOB_RESUME_UNAVAILABLE", "The submitted resume is unavailable.");
  return row.resumeSnapshot;
}
