import { studyAbroadMilestones, type PaymentMode, type StudyAbroadCaseStatus, type StudyAbroadManager,
  type StudyAbroadMilestone, type StudyService } from "@tig/contracts";
import type { TransactionSql } from "postgres";
import { db } from "../../db/database.js";
import { HttpError } from "../../http-error.js";
import { appendStudyEvent, missingStudyCase, readStudyCase, type StudyCaseAccess, type StudyCaseStaffAccess } from "./cases.js";

async function lockStudyCase(sql: TransactionSql, id: string, mode: PaymentMode, access: StudyCaseAccess, service: StudyService) {
  const permitted = access.kind === "student" ? sql`c.user_id = ${access.userId}`
    : access.kind === "manager" ? sql`c.manager_id = ${access.userId}` : sql`TRUE`;
  const [record] = await sql<{ status: StudyAbroadCaseStatus; milestone: StudyAbroadMilestone; managerId: string | null }[]>`
    SELECT c.status, c.milestone, c.manager_id FROM study_abroad_cases c JOIN study_abroad_offerings f ON f._id = c.offering_id
    WHERE c._id = ${id} AND c.mode = ${mode} AND f.service = ${service} AND ${permitted} FOR UPDATE OF c`;
  if (!record) throw missingStudyCase();
  if (record.status !== "active") throw new HttpError(409, "STUDY_ABROAD_CASE_INACTIVE", "This action requires an active paid case.");
  return record;
}

function requireChecklistOpen(milestone: StudyAbroadMilestone) {
  if (milestone !== "preparing_documents") {
    throw new HttpError(409, "STUDY_ABROAD_CHECKLIST_CLOSED", "The checklist closes when the case is ready to apply.");
  }
}

export function studyAbroadManagers() {
  return db()<StudyAbroadManager[]>`SELECT _id AS id, name, email FROM users WHERE status = 'active' AND 'counsellor' = ANY(roles)
    ORDER BY name, _id LIMIT 100`;
}

export async function assignStudyManager(id: string, managerId: string, actor: string, mode: PaymentMode, service: StudyService) {
  const access = { kind: "admin" } as const;
  await db().begin(async (sql) => {
    const current = await lockStudyCase(sql, id, mode, access, service);
    const [manager] = await sql<{ name: string }[]>`SELECT name FROM users WHERE _id = ${managerId} AND status = 'active' AND 'counsellor' = ANY(roles)`;
    if (!manager) throw new HttpError(404, "STUDY_ABROAD_MANAGER_NOT_FOUND", "Choose an active account with the counsellor role.");
    if (current.managerId === managerId) return;
    await sql`UPDATE study_abroad_cases SET manager_id = ${managerId}, updated_at = now() WHERE _id = ${id}`;
    await appendStudyEvent(sql, id, "manager_assigned", actor, manager.name);
  });
  return readStudyCase(access, mode, id, service);
}

export async function recordChecklistReadiness(id: string, itemId: string, ready: boolean, userId: string, mode: PaymentMode, service: StudyService) {
  const access = { kind: "student", userId } as const;
  await db().begin(async (sql) => {
    const current = await lockStudyCase(sql, id, mode, access, service);
    requireChecklistOpen(current.milestone);
    const [updated] = await sql`UPDATE study_abroad_checklist SET status = ${ready ? "ready" : "pending"},
      review_note = CASE WHEN status = 'changes_requested' THEN review_note ELSE NULL END
      WHERE _id = ${itemId} AND case_id = ${id}
        AND (status = 'ready' OR (${ready} AND status IN ('pending', 'changes_requested'))) RETURNING _id`;
    if (!updated) throw new HttpError(409, "STUDY_ABROAD_DOCUMENT_UNAVAILABLE", "This checklist item can no longer be updated.");
    await sql`UPDATE study_abroad_cases SET updated_at = now() WHERE _id = ${id}`;
  });
  return readStudyCase(access, mode, id, service);
}

export async function reviewStudyChecklist(id: string, itemId: string, status: "accepted" | "changes_requested", note: string | undefined,
  access: StudyCaseStaffAccess, mode: PaymentMode, service: StudyService) {
  await db().begin(async (sql) => {
    const current = await lockStudyCase(sql, id, mode, access, service);
    requireChecklistOpen(current.milestone);
    const [updated] = await sql`UPDATE study_abroad_checklist SET status = ${status}, review_note = ${note ?? null}
      WHERE _id = ${itemId} AND case_id = ${id} AND status = 'ready' RETURNING _id`;
    if (!updated) throw new HttpError(409, "STUDY_ABROAD_ITEM_NOT_READY", "Wait for the student to mark this item ready.");
    await sql`UPDATE study_abroad_cases SET updated_at = now() WHERE _id = ${id}`;
  });
  return readStudyCase(access, mode, id, service);
}

export async function moveStudyMilestone(id: string, milestone: StudyAbroadMilestone, actor: string, note: string | undefined,
  access: StudyCaseStaffAccess, mode: PaymentMode, service: StudyService) {
  await db().begin(async (sql) => {
    const current = await lockStudyCase(sql, id, mode, access, service);
    if (current.milestone === milestone) return;
    if ((service === "study-abroad" && !current.managerId) ||
      studyAbroadMilestones[studyAbroadMilestones.indexOf(current.milestone) + 1] !== milestone) {
      throw new HttpError(409, "STUDY_ABROAD_MILESTONE_UNAVAILABLE", service === "study-in-india"
        ? "Record each admission milestone in order." : "Assign a case manager and record each milestone in order.");
    }
    if (milestone === "ready_to_apply") {
      const [pending] = await sql`SELECT _id FROM study_abroad_checklist WHERE case_id = ${id} AND required AND status <> 'accepted' LIMIT 1`;
      if (pending) throw new HttpError(409, "STUDY_ABROAD_DOCUMENTS_INCOMPLETE", "Accept all required checklist items before marking this case ready.");
    }
    await sql`UPDATE study_abroad_cases SET milestone = ${milestone}, status = ${milestone === "completed" ? "completed" : "active"},
      updated_at = now() WHERE _id = ${id}`;
    await appendStudyEvent(sql, id, milestone, actor, note);
  });
  return readStudyCase(access, mode, id, service);
}
