import type { LiveSession, LiveSessionDraft, UpcomingLiveSession } from "@tig/contracts";
import type { TransactionSql } from "postgres";
import { db, newId } from "../../db/database.js";
import { HttpError } from "../../http-error.js";
import { lockClass, requireClassStudent } from "./classes.js";

type Scope = { teacherId: string } | { studentId: string };
type SessionChange = { action: "reschedule"; draft: LiveSessionDraft } | { action: "cancel" };
const missing = () => new HttpError(404, "SESSION_NOT_FOUND", "Live session not found.");

export async function listClassSessions(classId: string, scope: Scope) {
  return db().begin(async (sql) => {
    await lockClass(sql, classId, scope);
    if ("studentId" in scope) await requireClassStudent(sql, classId, scope.studentId);
    return sql<LiveSession[]>`SELECT _id AS id, title, starts_at, ends_at, revision, cancelled_at,
      CASE WHEN cancelled_at IS NULL THEN meeting_url END AS meeting_url,
      cancelled_at IS NULL AND starts_at > now() AS can_reschedule
      FROM teaching_sessions WHERE class_id = ${classId} AND ends_at > now()
      ORDER BY starts_at, _id`;
  });
}

export async function upcomingLiveSessions(scope: Scope, limit: number): Promise<UpcomingLiveSession[]> {
  const sql = db();
  return sql<UpcomingLiveSession[]>`SELECT s._id AS id, s.title, s.starts_at, s.ends_at, c._id AS class_id, c.title AS class_title
    FROM teaching_sessions s JOIN teaching_classes c ON c._id = s.class_id
    WHERE s.cancelled_at IS NULL AND s.ends_at > now()
      AND ${"teacherId" in scope ? sql`c.teacher_id = ${scope.teacherId}` : sql`EXISTS (
        SELECT 1 FROM teaching_roster r WHERE r.class_id = c._id AND r.student_id = ${scope.studentId} AND r.active
      )`}
    ORDER BY s.starts_at, s._id LIMIT ${limit}`;
}

async function checkTimeSlot(sql: TransactionSql, classId: string, draft: LiveSessionDraft, exclude?: string) {
  const start = new Date(draft.startsAt);
  const end = new Date(draft.endsAt);
  if (start.getTime() <= Date.now() || end <= start) {
    throw new HttpError(400, "INVALID_SESSION_TIME", "Choose a future start and an end time after it.");
  }
  const [conflict] = await sql`SELECT 1 FROM teaching_sessions
    WHERE class_id = ${classId} AND cancelled_at IS NULL AND starts_at < ${end} AND ends_at > ${start}
    ${exclude ? sql`AND _id <> ${exclude}` : sql``} LIMIT 1`;
  if (conflict) throw new HttpError(409, "SESSION_OVERLAP", "This class already has a live session during that time.");
  return { start, end };
}

export async function createLiveSession(teacherId: string, classId: string, draft: LiveSessionDraft) {
  return db().begin(async (sql) => {
    await lockClass(sql, classId, { teacherId }, true);
    const { start, end } = await checkTimeSlot(sql, classId, draft);
    const [session] = await sql<LiveSession[]>`INSERT INTO teaching_sessions (_id, class_id, title, starts_at, ends_at, meeting_url)
      VALUES (${newId()}, ${classId}, ${draft.title}, ${start}, ${end}, ${draft.meetingUrl})
      RETURNING _id AS id, title, starts_at, ends_at, meeting_url, cancelled_at, revision, TRUE AS can_reschedule`;
    return session;
  });
}

export async function changeLiveSession(teacherId: string, classId: string, id: string, revision: number, change: SessionChange) {
  return db().begin(async (sql) => {
    await lockClass(sql, classId, { teacherId }, true);
    const [current] = await sql<{ revision: number; startsAt: Date; endsAt: Date; cancelledAt: Date | null }[]>`
      SELECT revision, starts_at, ends_at, cancelled_at FROM teaching_sessions WHERE _id = ${id} AND class_id = ${classId}`;
    if (!current) throw missing();
    if (current.revision !== revision) throw new HttpError(409, "SESSION_CHANGED", "This session changed. Reload the schedule before editing.");
    if (current.cancelledAt || current.endsAt.getTime() <= Date.now() ||
      (change.action === "reschedule" && current.startsAt.getTime() <= Date.now())) {
      throw new HttpError(409, "SESSION_CLOSED", "This session is no longer available for that change.");
    }
    if (change.action === "cancel") {
      const [session] = await sql<LiveSession[]>`UPDATE teaching_sessions SET cancelled_at = now(), revision = revision + 1
        WHERE _id = ${id} RETURNING _id AS id, title, starts_at, ends_at, NULL AS meeting_url, cancelled_at, revision, FALSE AS can_reschedule`;
      return session;
    }
    const { start, end } = await checkTimeSlot(sql, classId, change.draft, id);
    const [session] = await sql<LiveSession[]>`UPDATE teaching_sessions SET title = ${change.draft.title},
      starts_at = ${start}, ends_at = ${end}, meeting_url = ${change.draft.meetingUrl}, revision = revision + 1
      WHERE _id = ${id} RETURNING _id AS id, title, starts_at, ends_at, meeting_url, cancelled_at, revision, TRUE AS can_reschedule`;
    return session;
  });
}
