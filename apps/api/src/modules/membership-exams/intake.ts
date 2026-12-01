import type { ExamIntake, ExamIntakeSettings, MembershipCategory } from "@tig/contracts";
import type { TransactionSql } from "postgres";
import { db, newId } from "../../db/database.js";

export function intakeTracks() {
  return db()<ExamIntake[]>`SELECT category, accepting FROM membership_exam_intake`;
}

export async function intakeSettings(): Promise<ExamIntakeSettings> {
  const [tracks, rows] = await db().begin("isolation level repeatable read read only", async (sql) => {
    const tracks = await sql<ExamIntake[]>`SELECT category, accepting FROM membership_exam_intake ORDER BY category DESC`;
    const changes = await sql<(ExamIntake & { id: string; actor: string; changedAt: Date })[]>`
      SELECT a._id AS id, a.category, a.accepting, u.name AS actor, a.changed_at
      FROM membership_exam_intake_audit a JOIN users u ON u._id = a.actor_id
      ORDER BY a.changed_at DESC, a._id DESC LIMIT 10`;
    return [tracks, changes] as const;
  });
  return { tracks, changes: rows.map((change) => ({ ...change, changedAt: change.changedAt.toISOString() })) };
}

export async function setExamIntake(category: MembershipCategory, accepting: boolean, actorId: string) {
  await db().begin(async (sql) => {
    const [change] = await sql`UPDATE membership_exam_intake SET accepting = ${accepting}
      WHERE category = ${category} AND accepting <> ${accepting} RETURNING category`;
    if (change) await sql`INSERT INTO membership_exam_intake_audit (_id, category, accepting, actor_id)
      VALUES (${newId()}, ${category}, ${accepting}, ${actorId})`;
  });
}

export async function lockExamIntake(sql: TransactionSql, category: MembershipCategory) {
  const [track] = await sql<ExamIntake[]>`SELECT accepting FROM membership_exam_intake WHERE category = ${category} FOR SHARE`;
  return track?.accepting === true;
}
