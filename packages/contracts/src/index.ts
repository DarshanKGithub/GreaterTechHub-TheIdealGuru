export type ApiSuccess<Data> = {
  data: Data;
  meta: Record<string, never>;
};

export type ApiError = {
  error: {
    code: string;
    message: string;
    requestId: string;
  };
};

export type Liveness = { status: "live" };

export type Readiness = {
  status: "ready";
  database: "connected" | "disabled";
};

export const learningModuleLabels = {
  "english-language": "English Language",
  schooling: "Schooling",
  "college-programs": "College Programs",
  "competitive-coaching": "Competitive Coaching",
  "certified-courses": "Certified Courses",
  "talent-hunt": "Talent Hunt",
  "foreign-languages": "Foreign Languages",
} as const;

export const minimumCoursePaymentPaise = 100;
export const certifiedCourseFeePaise = 300_000;

export type LearningModule = keyof typeof learningModuleLabels;
export type CourseStatus = "draft" | "published" | "archived";
import type { TalentHunt } from "./talent-hunt.js";
import type { AcademicProgram, AcademicProgramDraft } from "./academic-program.js";
import type { LanguageCourseOption, LanguageLesson, LanguageProgress } from "./language-course.js";
import type { CoachingCategory, CoachingProgress } from "./coaching.js";

export type CourseSummary = {
  id: string;
  module: LearningModule;
  title: string;
  description: string;
  pricePaise: number | null;
  lessonCount: number;
  talentHunt?: TalentHunt;
  program?: AcademicProgram;
  languageOption?: LanguageCourseOption;
  coachingCategory?: CoachingCategory;
};
export type LessonContent = { title: string; content: string };
export type CourseDraft = Omit<CourseSummary, "id" | "lessonCount" | "program"> & {
  lessons: (LessonContent & { language?: LanguageLesson })[];
  program?: AcademicProgramDraft;
};
export type AdminCourse = CourseSummary & { status: CourseStatus };
export type Enrollment = {
  id: string;
  course: CourseSummary;
  pricePaise: number | null;
  status: "requested" | "active" | "completed" | "cancelled" | "refunded";
  completedLessons: number;
  requiredAssessments: number;
  passedRequiredAssessments: number;
  paymentOrderId?: string;
  paymentMode?: MembershipOrder["mode"];
  canOpenLessons: boolean;
  certificateCode?: string;
  languageProgress?: LanguageProgress;
  coachingProgress?: CoachingProgress;
};
export type CourseLesson = LessonContent & {
  id: string; completed: boolean; subject?: string; language?: LanguageLesson; speakingCompleted?: boolean;
};

export type VerifiedCertificate = {
  code: string;
  status: "valid";
  recipientName: string;
  courseTitle: string;
  issuedAt: string;
  test: boolean;
};
export type CertificateVerification = VerifiedCertificate | { code: string; status: "revoked"; test: boolean };

export const roles = [
  "student", "parent", "teacher", "counsellor", "employer", "partner",
  "finance", "support", "admin", "super_admin",
] as const;

export type Role = (typeof roles)[number];

export const roleLabels: Record<Role, string> = {
  student: "Student / customer",
  parent: "Parent",
  teacher: "Teacher",
  counsellor: "Counsellor / clinician",
  employer: "Employer / institute",
  partner: "Service partner / seller",
  finance: "Finance",
  support: "Support",
  admin: "Admin",
  super_admin: "Super admin",
};

export type Account = {
  id: string;
  email: string;
  name: string;
  roles: Role[];
  mfaEnabled: boolean;
};

export type LoginResult =
  | { status: "authenticated"; account: Account }
  | { status: "mfa_enrollment_required" }
  | { status: "mfa_required" };

export type PrivilegedMfaSetup = { secret: string; qrCode: string };
export type PrivilegedMfaEnrollment = { recoveryCodes: string[] };
export type ActiveSession = {
  id: string;
  current: boolean;
  lastRefreshedAt: string | null;
  expiresAt: string;
};

export const membershipCategories = ["school", "college"] as const;
export type MembershipCategory = (typeof membershipCategories)[number];

export type MembershipPlan = {
  category: MembershipCategory;
  billingPeriod: "year" | "semester";
  version: number;
  currency: "INR";
  basePricePaise: number;
};

export type DiscountTier = { minimumScorePercent: number; discountPercent: number };
export type MembershipPlans = { plans: MembershipPlan[]; discountTiers: DiscountTier[] };

export type ExamQuestion = {
  id: string;
  prompt: string;
  options: { id: string; text: string }[];
};
export type ExamAnswer = { questionId: string; optionId: string };

export type ExamSummary = {
  id: string;
  category: MembershipCategory;
  version: number;
  durationMinutes: number;
  questionCount: number;
  practice: boolean;
  acceptingNewAttempts?: boolean;
};

export type ExamResult = {
  practice: boolean;
  correctCount: number;
  questionCount: number;
  scorePercent: number;
  minimumScorePercent: number;
  discountPercent: number;
  pricing: MembershipPlan & {
    rulesVersion: number;
    discountAmountPaise: number;
    totalPaise: number;
  };
  finalizedAt: string;
};

export type ExamAttemptSummary = {
  id: string;
  exam: ExamSummary;
  status: "started" | "graded" | "expired";
  startedAt: string;
  expiresAt: string;
};

export type ExamAttempt = ExamAttemptSummary & { serverTime: string } & (
  | { status: "started"; questions: ExamQuestion[]; answers: ExamAnswer[]; revision: number }
  | { status: "graded"; result: ExamResult }
  | { status: "expired" }
);

export type SavedExamAnswers = { answers: ExamAnswer[]; revision: number; serverTime: string };

export type MembershipExams = {
  exams: ExamSummary[];
  currentAttempts: ExamAttemptSummary[];
  previousAttempts: ExamAttemptSummary[];
};

export type CheckoutPricing = ExamResult["pricing"] & { scorePercent: number; discountPercent: number };
export type MembershipQuote = { id: string; attemptId: string; pricing: CheckoutPricing; expiresAt: string };

export type MembershipOrder = {
  id: string;
  orderNumber: string;
  attemptId: string;
  pricing: CheckoutPricing;
  mode: "test" | "live";
  status: "pending" | "fulfilled" | "refund_pending" | "partially_refunded" | "refunded";
  paymentStatus: "awaiting" | "failed" | "verifying" | "captured";
  createdAt: string;
  refundedPaise: number;
  refundRequestedAt?: string;
  disputeStatus?: string;
  receipt?: { paymentId: string; paidAt: string };
};

export type CoursePricing = { courseId: string; title: string; currency: "INR"; totalPaise: number; talentHunt?: boolean };
export type CourseOrder = Omit<MembershipOrder, "attemptId" | "pricing"> & {
  enrollmentId: string;
  pricing: CoursePricing;
  canOpenLessons: boolean;
};

export type Membership = {
  id: string;
  orderId: string;
  pricing: CheckoutPricing;
  mode: MembershipOrder["mode"];
  startsAt: string;
  endsAt: string;
  status: "active" | "expired" | "cancelled";
};

export type RazorpayCheckout = {
  keyId: string;
  orderId: string;
  amountPaise: number;
  currency: "INR";
};

export type RazorpayConfirmation = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};

export * from "./resume.js";
export * from "./dashboard.js";
export * from "./teaching.js";
export * from "./assessment.js";
export * from "./talent-hunt.js";
export * from "./academic-program.js";
export * from "./language-course.js";
export * from "./coaching.js";
export * from "./career-counselling.js";
export * from "./internships.js";
export * from "./job-applications.js";
export * from "./job-information.js";
export * from "./study-abroad.js";
export * from "./education-visa.js";
export * from "./support.js";
export * from "./content.js";
export * from "./services.js";
