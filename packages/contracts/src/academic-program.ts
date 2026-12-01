import type { LessonContent } from "./index.js";

export const academicProgramFeePaise = 250_000;
export const academicProgramModules = ["schooling", "college-programs"] as const;
export const isAcademicProgram = (module: string) => academicProgramModules.some((item) => item === module);

export type AcademicSubject = { title: string; lectures: LessonContent[] };
export type AcademicProgramDraft = {
  startsOn: string;
  /** Older clients may send the computed end date for College Programs. */
  endsOn?: string;
  examOpensAt: string;
  examClosesAt: string;
  resultsAt?: string;
  internshipStartsOn: string;
  previousSessionId?: string;
  subjects: AcademicSubject[];
};

export type AcademicProgram = Omit<AcademicProgramDraft, "subjects" | "endsOn" | "resultsAt"> & {
  endsOn: string;
  resultsAt: string;
  internshipEndsOn: string;
  subjects: string[];
  previousSessionTitle?: string;
};

export type Internship = {
  organization: string;
  role: string;
  status: "in_progress" | "submitted" | "completed";
  summary?: string;
  reviewNote?: string;
};
export type ProgramProgress = {
  program: AcademicProgram;
  examPassed: boolean;
  resultsReleased: boolean;
  canStartInternship: boolean;
  canSubmitInternship: boolean;
  internship?: Internship;
  nextSessions: { id: string; title: string; module: "schooling" | "college-programs" }[];
};
export type InternshipReview = { enrollmentId: string; studentName: string; internship: Internship };
