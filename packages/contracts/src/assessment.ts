import type { ExamAnswer, ExamQuestion } from "./index.js";
import type { TalentHunt } from "./talent-hunt.js";
import type { AcademicProgram } from "./academic-program.js";
import type { CoachingCategory } from "./coaching.js";

export const assessmentKindLabels = { quiz: "Quiz", assessment: "Assessment", mock_test: "Mock test" } as const;
export type AssessmentKind = keyof typeof assessmentKindLabels;
export type AssessmentDraft = {
  title: string;
  kind: AssessmentKind;
  durationMinutes: number | null;
  passPercent: number;
  maxAttempts: number;
  required: boolean;
  questions: (ExamQuestion & { correctOptionId: string })[];
};
export type AssessmentSummary = Omit<AssessmentDraft, "questions"> & {
  id: string;
  version: number;
  questionCount: number;
};
export type AdminAssessment = {
  id: string;
  archived: boolean;
  published?: AssessmentSummary;
  draft?: AssessmentDraft & { version: number; revision: number };
};
export type AssessmentResult = {
  correctCount: number;
  questionCount: number;
  scorePercent: number;
  passPercent: number;
  passed: boolean;
  submittedAt: string;
};
export type AssessmentAttemptSummary = {
  id: string;
  assessmentId: string;
  version: number;
  number: number;
  title: string;
  status: "started" | "graded" | "expired";
  result?: AssessmentResult;
  resultsAt?: string;
};
export type CourseAssessments = {
  available: (AssessmentSummary & { attemptsUsed: number; passed: boolean })[];
  attempts: AssessmentAttemptSummary[];
  talentHunt?: TalentHunt & { canStart: boolean; entryCode: string };
  program?: AcademicProgram & { canStart: boolean };
  coachingCategory?: CoachingCategory;
};
export type AssessmentAttempt = AssessmentAttemptSummary & {
  expiresAt: string | null;
  serverTime: string;
  questions?: ExamQuestion[];
  answers?: ExamAnswer[];
  revision?: number;
};
