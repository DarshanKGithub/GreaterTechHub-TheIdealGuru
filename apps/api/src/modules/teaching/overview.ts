import type { TeacherOverview } from "@tig/contracts";
import { db } from "../../db/database.js";
import { listClasses } from "./classes.js";
import { upcomingLiveSessions } from "./sessions.js";

export async function teacherOverview(teacherId: string, today: string): Promise<TeacherOverview> {
  const sql = db();
  const limit = 6;
  const [classes, pendingMarks, upcoming, activity, upcomingSessions] = await Promise.all([
    listClasses({ teacherId }),
    sql<TeacherOverview["pendingMarks"]>`
      SELECT a._id AS id, c._id AS class_id, c.title AS class_title, a.title, a.due_on::text AS due_on,
        count(*)::int AS missing
      FROM teaching_classes c
      JOIN teaching_assessments a ON a.class_id = c._id
      JOIN teaching_roster r ON r.class_id = c._id AND r.active
      JOIN users u ON u._id = r.student_id AND u.status = 'active' AND 'student' = ANY(u.roles)
      LEFT JOIN teaching_marks m ON m.assessment_id = a._id AND m.student_id = r.student_id
      WHERE c.teacher_id = ${teacherId} AND m.student_id IS NULL
        AND (a.due_on IS NULL OR a.due_on <= ${today}::date)
      GROUP BY a._id, c._id
      ORDER BY a.due_on NULLS LAST, a.created_at DESC, a._id LIMIT ${limit}`,
    sql<TeacherOverview["upcoming"]>`
      SELECT a._id AS id, c._id AS class_id, c.title AS class_title, a.title, a.due_on::text AS due_on
      FROM teaching_assessments a JOIN teaching_classes c ON c._id = a.class_id
      WHERE c.teacher_id = ${teacherId} AND a.due_on >= ${today}::date
      ORDER BY a.due_on, a._id LIMIT ${limit}`,
    sql<TeacherOverview["activity"]>`
      SELECT activity.id, c._id AS class_id, c.title AS class_title, activity.title, activity.kind, activity.created_at
      FROM teaching_classes c
      JOIN LATERAL (
        (SELECT _id AS id, title, 'lesson' AS kind, created_at
         FROM teaching_lessons WHERE class_id = c._id ORDER BY created_at DESC, _id DESC LIMIT ${limit})
        UNION ALL
        (SELECT _id AS id, title, 'assessment' AS kind, created_at
         FROM teaching_assessments WHERE class_id = c._id ORDER BY created_at DESC, _id DESC LIMIT ${limit})
      ) activity ON true
      WHERE c.teacher_id = ${teacherId}
      ORDER BY activity.created_at DESC, activity.kind, activity.id DESC LIMIT ${limit}`,
    upcomingLiveSessions({ teacherId }, limit),
  ]);
  return { classes, pendingMarks, upcoming, activity, upcomingSessions };
}
