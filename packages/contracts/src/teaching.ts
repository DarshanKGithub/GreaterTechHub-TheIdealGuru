export type ClassPerson = { id: string; name: string };
export type ClassSummary = { id: string; title: string; teacher: ClassPerson; studentCount: number };
export type ClassLesson = { id: string; title: string; content: string };
export type ClassMark = { studentId: string; points: number };
export type ClassAssessment = { id: string; title: string; instructions: string; maxPoints: number; dueOn: string | null };
export const classAttendanceStatuses = ["present", "absent", "excused"] as const;
export type ClassAttendanceStatus = (typeof classAttendanceStatuses)[number];
export type ClassAttendance = { day: string; status: ClassAttendanceStatus };

export type ClassRoster = { classroom: ClassSummary; students: ClassPerson[] };
export type TeacherClass = ClassRoster & {
  lessons: ClassLesson[];
  assessments: (ClassAssessment & { marks: ClassMark[] })[];
  attendance: (ClassAttendance & { studentId: string })[];
};
export type StudentClass = {
  classroom: Omit<ClassSummary, "studentCount">;
  lessons: ClassLesson[];
  assessments: (ClassAssessment & { points: number | null })[];
  attendance: ClassAttendance[];
};

export type LiveSessionDraft = { title: string; startsAt: string; endsAt: string; meetingUrl: string };
export type LiveSession = Omit<LiveSessionDraft, "meetingUrl"> & {
  id: string; revision: number; cancelledAt: string | null; meetingUrl: string | null; canReschedule: boolean;
};
export type UpcomingLiveSession = Pick<LiveSession, "id" | "title" | "startsAt" | "endsAt"> & {
  classId: string; classTitle: string;
};

type TeacherOverviewItem = { id: string; classId: string; classTitle: string; title: string };
export type TeacherOverview = {
  classes: ClassSummary[];
  upcomingSessions: UpcomingLiveSession[];
  pendingMarks: (TeacherOverviewItem & { dueOn: string | null; missing: number })[];
  upcoming: (TeacherOverviewItem & { dueOn: string })[];
  activity: (TeacherOverviewItem & { kind: "lesson" | "assessment"; createdAt: string })[];
};
