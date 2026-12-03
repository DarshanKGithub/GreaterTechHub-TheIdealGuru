import type {
  ClassAssessment, ClassAttendance, ClassAttendanceStatus, ClassLesson, ClassMark, StudentClass, StudentDashboardLearning, TeacherClass,
} from "@tig/contracts";
import type { TransactionSql } from "postgres";
import { db, newId } from "../../db/database.js";
import { HttpError } from "../../http-error.js";
import { lockClass, requireClassStudent, roster, studentClassSummary } from "./classes.js";

type LessonInput = Omit<ClassLesson, "id">;
type AssessmentInput = Omit<ClassAssessment, "id">;

function lessons(sql: TransactionSql, classId: string) {
  return sql<ClassLesson[]>`SELECT _id AS id, title, content FROM teaching_lessons
    WHERE class_id = ${classId} ORDER BY created_at, _id`;
}

function assessmentFields(sql: TransactionSql) {
  return sql`a._id AS id, a.title, a.instructions, a.max_points, a.due_on::text AS due_on`;
}

export function studentClassAssessments(studentId: string, limit: number, upcoming = false) {
  const sql = db();
  return sql<StudentDashboardLearning["classAssessments"]>`
    SELECT a._id AS id, c._id AS class_id, c.title AS class_title, a.title, a.max_points, a.due_on::text AS due_on, m.points
    FROM teaching_roster r JOIN teaching_classes c ON c._id = r.class_id
    JOIN teaching_assessments a ON a.class_id = c._id
    LEFT JOIN teaching_marks m ON m.assessment_id = a._id AND m.student_id = r.student_id
    WHERE r.student_id = ${studentId} AND r.active
      ${upcoming ? sql`AND a.due_on >= (now() AT TIME ZONE 'UTC')::date AND m.points IS NULL` : sql``}
    ORDER BY ${upcoming ? sql`a.due_on, a._id` : sql`a.created_at DESC, a._id DESC`} LIMIT ${limit}
  `;
}

export function teacherClass(teacherId: string, classId: string, day: string): Promise<TeacherClass> {
  return db().begin(async (sql) => {
    await lockClass(sql, classId, { teacherId });
    const classRoster = await roster(sql, classId);
    const studentIds = classRoster.students.map(({ id }) => id);
    const [content, assessments, marks, attendance] = await Promise.all([
      lessons(sql, classId),
      sql<ClassAssessment[]>`SELECT ${assessmentFields(sql)} FROM teaching_assessments a
        WHERE a.class_id = ${classId} ORDER BY a.created_at, a._id`,
      sql<(ClassMark & { assessmentId: string })[]>`SELECT assessment_id, student_id, points
        FROM teaching_marks WHERE class_id = ${classId} AND student_id = ANY(${studentIds}::text[])`,
      sql<(ClassAttendance & { studentId: string })[]>`SELECT student_id, day::text AS day, status
        FROM teaching_attendance WHERE class_id = ${classId} AND day = ${day} AND student_id = ANY(${studentIds}::text[])`,
    ]);
    const marksByAssessment = new Map<string, ClassMark[]>();
    for (const { assessmentId, studentId, points } of marks) {
      const recorded = marksByAssessment.get(assessmentId) ?? [];
      recorded.push({ studentId, points });
      marksByAssessment.set(assessmentId, recorded);
    }
    return { ...classRoster, lessons: content,
      assessments: assessments.map((assessment) => ({ ...assessment, marks: marksByAssessment.get(assessment.id) ?? [] })),
      attendance };
  });
}

export function studentClass(studentId: string, classId: string): Promise<StudentClass> {
  return db().begin(async (sql) => {
    await lockClass(sql, classId, { studentId });
    await requireClassStudent(sql, classId, studentId);
    const [classroom, content, assessments, attendance] = await Promise.all([
      studentClassSummary(sql, classId),
      lessons(sql, classId),
      sql<StudentClass["assessments"]>`SELECT ${assessmentFields(sql)}, m.points
        FROM teaching_assessments a
        LEFT JOIN teaching_marks m ON m.assessment_id = a._id AND m.student_id = ${studentId}
        WHERE a.class_id = ${classId} ORDER BY a.created_at, a._id`,
      sql<ClassAttendance[]>`SELECT day::text AS day, status FROM teaching_attendance
        WHERE class_id = ${classId} AND student_id = ${studentId} ORDER BY day DESC LIMIT 30`,
    ]);
    return { classroom, lessons: content, assessments, attendance };
  });
}

export function saveLesson(teacherId: string, classId: string, { title, content }: LessonInput, lessonId?: string) {
  return db().begin(async (sql) => {
    await lockClass(sql, classId, { teacherId }, true);
    const [lesson] = lessonId
      ? await sql<ClassLesson[]>`UPDATE teaching_lessons SET title = ${title}, content = ${content}
        WHERE _id = ${lessonId} AND class_id = ${classId} RETURNING _id AS id, title, content`
      : await sql<ClassLesson[]>`INSERT INTO teaching_lessons (_id, class_id, title, content)
        VALUES (${newId()}, ${classId}, ${title}, ${content}) RETURNING _id AS id, title, content`;
    if (!lesson) throw new HttpError(404, "CLASS_LESSON_NOT_FOUND", "Lesson not found in this class.");
    return lesson;
  });
}

export function createClassAssessment(teacherId: string, classId: string, input: AssessmentInput) {
  return db().begin(async (sql) => {
    await lockClass(sql, classId, { teacherId }, true);
    const [assessment] = await sql<ClassAssessment[]>`INSERT INTO teaching_assessments AS a
      (_id, class_id, title, instructions, max_points, due_on)
      VALUES (${newId()}, ${classId}, ${input.title}, ${input.instructions}, ${input.maxPoints}, ${input.dueOn})
      RETURNING ${assessmentFields(sql)}`;
    return assessment;
  });
}

const missingAssessment = () => new HttpError(404, "CLASS_ASSESSMENT_NOT_FOUND", "Assessment not found in this class.");

export function updateClassAssessment(teacherId: string, classId: string, assessmentId: string,
  input: Omit<AssessmentInput, "maxPoints">) {
  return db().begin(async (sql) => {
    await lockClass(sql, classId, { teacherId }, true);
    const [assessment] = await sql<ClassAssessment[]>`UPDATE teaching_assessments AS a
      SET title = ${input.title}, instructions = ${input.instructions}, due_on = ${input.dueOn}
      WHERE _id = ${assessmentId} AND class_id = ${classId} RETURNING ${assessmentFields(sql)}`;
    if (!assessment) throw missingAssessment();
    return assessment;
  });
}

export async function saveMark(teacherId: string, classId: string, assessmentId: string, studentId: string, points: number) {
  await db().begin(async (sql) => {
    await lockClass(sql, classId, { teacherId }, true);
    await requireClassStudent(sql, classId, studentId);
    const [assessment] = await sql<{ maxPoints: number }[]>`SELECT max_points FROM teaching_assessments
      WHERE _id = ${assessmentId} AND class_id = ${classId}`;
    if (!assessment) throw missingAssessment();
    if (points > assessment.maxPoints) throw new HttpError(400, "CLASS_MARK_OUT_OF_RANGE", "Enter points within this assessment’s maximum.");
    await sql`INSERT INTO teaching_marks (assessment_id, class_id, student_id, points)
      VALUES (${assessmentId}, ${classId}, ${studentId}, ${points})
      ON CONFLICT (assessment_id, student_id) DO UPDATE SET points = EXCLUDED.points`;
  });
}

export async function saveClassAttendance(teacherId: string, classId: string, studentId: string, day: string, status: ClassAttendanceStatus) {
  await db().begin(async (sql) => {
    await lockClass(sql, classId, { teacherId }, true);
    await requireClassStudent(sql, classId, studentId);
    const [attended] = await sql`INSERT INTO teaching_attendance (class_id, student_id, day, status)
      SELECT ${classId}, ${studentId}, ${day}::date, ${status} WHERE ${day}::date <= (now() AT TIME ZONE 'UTC')::date
      ON CONFLICT (class_id, student_id, day) DO UPDATE SET status = EXCLUDED.status RETURNING student_id`;
    if (!attended) throw new HttpError(400, "CLASS_ATTENDANCE_DATE", "Choose today or an earlier attendance date.");
  });
}
