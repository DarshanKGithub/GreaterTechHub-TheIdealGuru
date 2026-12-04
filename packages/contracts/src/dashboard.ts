import type { Account, Enrollment, ExamSummary, Membership, MembershipCategory, MembershipExams, MembershipOrder, MembershipPlans, Role } from "./index.js";
import type { AssessmentAttemptSummary } from "./assessment.js";
import type { ResumeSummary } from "./resume.js";
import type { ClassSummary, UpcomingLiveSession } from "./teaching.js";

export type PaymentMode = MembershipOrder["mode"];
export type ReportDays = 7 | 30 | 90;

export type MemberOnboarding =
  | { step: "exam"; attemptId?: string }
  | { step: "payment"; attemptId: string }
  | { step: "payment"; orderId: string }
  | { step: "resume"; resumeId?: string }
  | { step: "dashboard"; workspace?: "teacher" };

export type MemberDashboard = {
  account: Account;
  checkoutMode: PaymentMode | null;
  exams: MembershipExams | null;
  examResults: { attemptId: string; scorePercent: number; discountPercent: number }[];
  memberships: Membership[];
  orders: MembershipOrder[];
  resumes: ResumeSummary[];
  learning: StudentDashboardLearning | null;
};

export type StudentDashboardLearning = {
  enrollments: Enrollment[];
  classes: Omit<ClassSummary, "studentCount">[];
  attempts: { enrollmentId: string; courseTitle: string; attempt: AssessmentAttemptSummary }[];
  classAssessments: StudentClassAssessment[];
  upcomingClassAssessments: StudentClassAssessment[];
  upcomingSessions: UpcomingLiveSession[];
};

type StudentClassAssessment = {
  id: string; classId: string; classTitle: string; title: string; maxPoints: number; dueOn: string | null; points: number | null;
};

export type ExamIntake = { category: MembershipCategory; accepting: boolean };
export type ExamIntakeSettings = {
  tracks: ExamIntake[];
  changes: (ExamIntake & { id: string; actor: string; changedAt: string })[];
};

export type AdminReport = {
  mode: PaymentMode;
  days: ReportDays;
  since: string;
  generatedAt: string;
  funnel: { registered: number; startedExam: number; paid: number };
  payments: {
    ordersPlaced: number; pendingOrders: number; capturedOrders: number;
    grossPaise: number; refundedPaise: number; netCapturedPaise: number;
  };
  activeMemberships: number;
  orders: MembershipOrder[];
  examCatalog: ExamSummary[];
  membershipPlans: MembershipPlans;
};

export const reportServices = {
  membership: "Membership",
  course: "Learning courses",
  booking: "Counselling",
  internship: "Internships",
  job_package: "Job application packages",
  study_abroad: "Admissions guidance",
  education_visa: "Education visa",
  service: "Bookings and store",
} as const;

export type ReportService = keyof typeof reportServices;
export type ReportTotals = {
  placed: number; captured: number; grossPaise: number; refundedPaise: number; netPaise: number;
};
export type ReportPeriod = {
  from: string; to: string; totals: ReportTotals;
  daily: ({ day: string } & ReportTotals)[];
  services: ({ service: ReportService } & ReportTotals)[];
};
export type OperationsReport = {
  mode: PaymentMode; generatedAt: string; current: ReportPeriod; previous: ReportPeriod;
};
export type OperationsExport = "daily" | "services";

export type AdminAccount = {
  id: string;
  name: string;
  email: string;
  roles: Role[];
  status: "active" | "pending";
  registeredAt: string;
};

export type AdminAccounts = { accounts: AdminAccount[]; nextCursor: string | null };
