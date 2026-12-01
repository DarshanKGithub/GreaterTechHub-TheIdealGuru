import type { MembershipOrder } from "./index.js";

export const jobPackageOptions = {
  "10-companies": { label: "10 companies", credits: 10, pricePaise: 200_000 },
  "20-companies": { label: "20 companies", credits: 20, pricePaise: 240_000 },
  "50-companies": { label: "50 companies", credits: 50, pricePaise: 250_000 },
  unlimited: { label: "Unlimited", credits: null, pricePaise: 320_000 },
} as const;

export const jobResumeConsentVersion = "job-application-v1";
export type JobPackageOption = keyof typeof jobPackageOptions;
export type JobPackage = {
  id: string; option: JobPackageOption; title: string; description: string;
  pricePaise: number; credits: number | null; validityDays: number | null; status: "draft" | "published" | "archived";
};
export type JobPackagePricing = {
  title: string; option: JobPackageOption; credits: number | null; validityDays: number | null;
  currency: "INR"; totalPaise: number;
};
export type JobPackageOrder = Omit<MembershipOrder, "attemptId" | "pricing"> & {
  packageId: string; pricing: JobPackagePricing; canPay: boolean;
  remaining: number | null; expiresAt?: string; canApply: boolean;
};
export type JobApplicationStatus = "submitted" | "reviewing" | "sent" | "accepted" | "rejected" | "withdrawn";
export const jobApplicationTransitions: Record<JobApplicationStatus, readonly JobApplicationStatus[]> = {
  submitted: ["reviewing", "rejected"], reviewing: ["sent", "rejected"], sent: ["accepted", "rejected"],
  accepted: [], rejected: [], withdrawn: [],
};
export type JobApplicationEvent = { status: JobApplicationStatus; at: string; note?: string };
export type JobApplication = {
  id: string; orderId: string; company: string; role: string; resumeTitle: string;
  status: JobApplicationStatus; createdAt: string; updatedAt: string; consentActive: boolean; history: JobApplicationEvent[];
};
export type StaffJobApplication = JobApplication & { applicantName: string; applicantEmail: string };
export type MyJobApplications = { orders: JobPackageOrder[]; applications: JobApplication[] };
