import type { MembershipOrder } from "./index.js";

export const studyAbroadFeePaise = 2_000_000;
export const studyInIndiaFeePaise = 200_000;
export type StudyService = "study-abroad" | "study-in-india";
export type IndiaAdmission = { city: string; state: string; eligibility: string; guidance?: string };
export const studyAbroadMilestones = ["preparing_documents", "ready_to_apply", "submitted", "decision_recorded", "completed"] as const;
export type StudyAbroadMilestone = (typeof studyAbroadMilestones)[number];
export type StudyAbroadCaseStatus = "awaiting_payment" | "active" | "completed" | "cancelled" | "refunded";
export type StudyAbroadChecklistDraft = { label: string; required: boolean };
export type StudyAbroadOfferingDraft = {
  university: string; country: string; program: string; description: string; checklist: StudyAbroadChecklistDraft[];
  admission?: IndiaAdmission; deadline?: string;
};
export type StudyAbroadOffering = StudyAbroadOfferingDraft & {
  id: string; status: "draft" | "published" | "archived"; pricePaise: number;
  acceptingApplications: boolean;
};
export type StudyAbroadDocumentState = "pending" | "ready" | "changes_requested" | "accepted";
export type StudyAbroadChecklistItem = StudyAbroadChecklistDraft & { id: string; status: StudyAbroadDocumentState; reviewNote?: string };
export type StudyAbroadCaseEvent = {
  event: StudyAbroadMilestone | "requested" | "payment_confirmed" | "manager_assigned" | "cancelled" | "refunded";
  at: string; note?: string;
};
export type StudyAbroadCase = {
  id: string; offeringId: string; orderId: string; university: string; country: string; program: string;
  status: StudyAbroadCaseStatus; milestone: StudyAbroadMilestone;
  manager?: { id: string; name: string }; checklist: StudyAbroadChecklistItem[]; history: StudyAbroadCaseEvent[];
  canPay: boolean; canUpdateChecklist: boolean; createdAt: string;
  admission?: IndiaAdmission;
};
export type StudyAbroadStaffCase = StudyAbroadCase & { studentName: string; studentEmail: string };
export type StudyAbroadManager = { id: string; name: string; email: string };
export type StudyAbroadPricing = { title: string; totalPaise: number; currency: "INR" };
export type StudyAbroadOrder = Omit<MembershipOrder, "pricing" | "attemptId"> & {
  pricing: StudyAbroadPricing; studyCase: StudyAbroadCase;
};
