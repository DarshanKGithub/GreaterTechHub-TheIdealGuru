import type { MembershipOrder } from "./index.js";

export const internshipOptions = {
  "institute-45-days": { host: "Institute", duration: "45 days", pricePaise: 400_000 },
  "institute-60-days": { host: "Institute", duration: "60 days", pricePaise: 600_000 },
  "company-45-days": { host: "Company", duration: "45 days", pricePaise: 650_000 },
  "company-60-days": { host: "Company", duration: "60 days", pricePaise: 800_000 },
  "company-6-months": { host: "Company", duration: "6 months", pricePaise: 1_500_000 },
} as const;

export type InternshipOption = keyof typeof internshipOptions;
export type InternshipListing = {
  id: string; title: string; organization: string; description: string; eligibility: string;
  deadline: string; option: InternshipOption; pricePaise: number;
  status: "draft" | "published" | "archived"; verified: boolean;
};
export type InternshipStatus = "submitted" | "approved" | "rejected" | "active" | "completed" | "withdrawn" | "refunded";
export type InternshipApplication = {
  id: string; listingId: string; title: string; organization: string; option: InternshipOption;
  status: InternshipStatus; createdAt: string; orderId?: string; canPay: boolean;
  placement?: { mentor: string; instructions: string; startsOn: string; endsOn: string };
};
export type StaffInternshipApplication = InternshipApplication & {
  applicantName: string; applicantEmail: string; statement: string;
};
export type InternshipAttendance = { day: string; status: "present" | "absent" | "excused" };
export type InternshipAssignment = {
  id: string; title: string; instructions: string; submission: string | null; reviewed: boolean;
};
export type InternshipProgress = { attendance: InternshipAttendance[]; assignments: InternshipAssignment[] };
export type InternshipPricing = { title: string; currency: "INR"; totalPaise: number };
export type InternshipOrder = Omit<MembershipOrder, "attemptId" | "pricing"> & {
  pricing: InternshipPricing; application: InternshipApplication;
};
