import type { ClassPerson, ClassRoster, ClassSummary, StudentClass } from "@tig/contracts";
import type { Sql, TransactionSql } from "postgres";
import { db, newId } from "../../db/database.js";
import { HttpError } from "../../http-error.js";

type Database = Sql | TransactionSql;
type ClassScope = { teacherId: string } | { studentId: string } | undefined;

function visibility(sql: Database, scope: ClassScope) {
  if (!scope) return sql`TRUE`;
  if ("teacherId" in scope) return sql`c.teacher_id = ${scope.teacherId}`;
  return sql`EXISTS (
    SELECT 1 FROM teaching_roster r WHERE r.class_id = c._id AND r.student_id = ${scope.studentId} AND r.active
  )`;
}

function classFields(sql: Database) {
  return sql`c._id AS id, c.title, jsonb_build_object('id', teacher._id, 'name', teacher.name) AS teacher`;
}

const studentCount = (sql: Database) => sql`(SELECT count(*)::int FROM teaching_roster r JOIN users u ON u._id = r.student_id
  WHERE r.class_id = c._id AND r.active AND u.status = 'active' AND 'student' = ANY(u.roles))`;

export function listClasses(scope?: { teacherId: string }): Promise<ClassSummary[]> {
  const sql = db();
  return sql<ClassSummary[]>`SELECT ${classFields(sql)}, ${studentCount(sql)} AS student_count
    FROM teaching_classes c JOIN users teacher ON teacher._id = c.teacher_id
    WHERE ${visibility(sql, scope)} ORDER BY c.title, c._id`;
}

type StudentClassSummary = StudentClass["classroom"];
export function listStudentClasses(studentId: string, limit?: number): Promise<StudentClassSummary[]> {
  const sql = db();
  return sql<StudentClassSummary[]>`SELECT ${classFields(sql)}
    FROM teaching_classes c JOIN users teacher ON teacher._id = c.teacher_id
    WHERE ${visibility(sql, { studentId })} ORDER BY c.title, c._id
    ${limit ? sql`LIMIT ${limit}` : sql``}`;
}

const missingClass = () => new HttpError(404, "CLASS_NOT_FOUND", "Class not found.");
const missingStudent = () => new HttpError(404, "CLASS_STUDENT_NOT_FOUND", "Student not found in this class.");

export async function lockClass(sql: TransactionSql, classId: string, scope?: ClassScope, write = false) {
  const [record] = await sql`SELECT c._id FROM teaching_classes c
    WHERE c._id = ${classId} AND ${visibility(sql, scope)} ${write ? sql`FOR NO KEY UPDATE` : sql`FOR SHARE`}`;
  if (!record) throw missingClass();
}

export async function roster(sql: TransactionSql, classId: string): Promise<ClassRoster> {
  const [classroom] = await sql<ClassSummary[]>`SELECT ${classFields(sql)}, ${studentCount(sql)} AS student_count
    FROM teaching_classes c JOIN users teacher ON teacher._id = c.teacher_id WHERE c._id = ${classId}`;
  const students = await sql<ClassPerson[]>`SELECT u._id AS id, u.name
    FROM teaching_roster r JOIN users u ON u._id = r.student_id
    WHERE r.class_id = ${classId} AND r.active AND u.status = 'active' AND 'student' = ANY(u.roles)
    ORDER BY u.name, u._id`;
  return { classroom, students };
}

export async function studentClassSummary(sql: TransactionSql, classId: string) {
  const [classroom] = await sql<StudentClassSummary[]>`SELECT ${classFields(sql)}
    FROM teaching_classes c JOIN users teacher ON teacher._id = c.teacher_id WHERE c._id = ${classId}`;
  return classroom;
}

export function classRoster(classId: string) {
  return db().begin(async (sql) => {
    await lockClass(sql, classId);
    return roster(sql, classId);
  });
}

async function accountForRole(sql: TransactionSql, email: string, role: "teacher" | "student") {
  const [account] = await sql<{ id: string }[]>`SELECT _id AS id FROM users
    WHERE email = ${email} AND status = 'active' AND ${role} = ANY(roles)`;
  if (!account) throw new HttpError(404, "CLASS_ACCOUNT_NOT_FOUND", `No active ${role} account matches that email.`);
  return account.id;
}

export function createClass(title: string, teacherEmail: string) {
  return db().begin(async (sql) => {
    const teacherId = await accountForRole(sql, teacherEmail, "teacher");
    const classId = newId();
    await sql`INSERT INTO teaching_classes (_id, title, teacher_id) VALUES (${classId}, ${title}, ${teacherId})`;
    return roster(sql, classId);
  });
}

export function assignTeacher(classId: string, teacherEmail: string) {
  return db().begin(async (sql) => {
    await lockClass(sql, classId, undefined, true);
    const teacherId = await accountForRole(sql, teacherEmail, "teacher");
    await sql`UPDATE teaching_classes SET teacher_id = ${teacherId} WHERE _id = ${classId}`;
    return roster(sql, classId);
  });
}

export function assignStudent(classId: string, studentEmail: string) {
  return db().begin(async (sql) => {
    await lockClass(sql, classId, undefined, true);
    const studentId = await accountForRole(sql, studentEmail, "student");
    await sql`INSERT INTO teaching_roster (class_id, student_id) VALUES (${classId}, ${studentId})
      ON CONFLICT (class_id, student_id) DO UPDATE SET active = true`;
    return roster(sql, classId);
  });
}

export async function removeStudent(classId: string, studentId: string) {
  await db().begin(async (sql) => {
    await lockClass(sql, classId, undefined, true);
    const [row] = await sql`UPDATE teaching_roster SET active = false
      WHERE class_id = ${classId} AND student_id = ${studentId} RETURNING student_id`;
    if (!row) throw missingStudent();
  });
}

export async function requireClassStudent(sql: TransactionSql, classId: string, studentId: string) {
  const [row] = await sql`SELECT r.student_id FROM teaching_roster r JOIN users u ON u._id = r.student_id
    WHERE r.class_id = ${classId} AND r.student_id = ${studentId} AND r.active
      AND u.status = 'active' AND 'student' = ANY(u.roles)`;
  if (!row) throw missingStudent();
}
