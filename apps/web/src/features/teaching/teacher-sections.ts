export const teacherSections = [
  { id: "students", title: "Students", icon: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-4m-3-12a4 4 0 0 1 0 8M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z" },
  { id: "attendance", title: "Attendance", icon: "M4 5h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm3-2v4m10-4v4M3 10h18m-12 6 2 2 4-4" },
  { id: "lessons", title: "Lessons", icon: "M12 6a5 5 0 0 0-4-2H3v15h5a5 5 0 0 1 4 2m0-15a5 5 0 0 1 4-2h5v15h-5a5 5 0 0 0-4 2m0-15v15" },
  { id: "assessments", title: "Assessments", icon: "M9 5H5v16h14V5h-4m-7 0a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2H8V5Zm0 7h8m-8 5h5" },
  { id: "marks", title: "Marks", icon: "M3 3v18h18M8 16v-3m5 3V9m5 7V5" },
  { id: "live-sessions", title: "Live sessions", icon: "M3 6h12v12H3zm12 4 6-3v10l-6-3" },
] as const;

export type TeacherSection = (typeof teacherSections)[number];
export type TeacherSectionId = TeacherSection["id"];
