import type { MembershipOrder } from "./index.js";

export const visaMaxDocumentBytes = 5 * 1024 * 1024;
export const visaDocumentTypes = ["application/pdf", "image/jpeg", "image/png"] as const;
export type VisaDocumentType = (typeof visaDocumentTypes)[number];
export type VisaChecklistEntry = { label: string; required: boolean };
export type VisaOfferingDraft = { country: string; title: string; description: string; checklist: VisaChecklistEntry[] };
export type VisaOffering = VisaOfferingDraft & { id: string; status: "draft" | "published" | "archived" };
export type VisaCaseStatus = "requested" | "quoted" | "active" | "submitted" | "decided" | "cancelled" | "refunded";
export type VisaItem = VisaChecklistEntry & {
  id: string; status: "pending" | "uploaded" | "changes_requested" | "accepted";
  document?: { type: VisaDocumentType; size: number; uploadedAt: string; version: string }; reviewNote?: string;
};
export type VisaQuote = {
  id: string; amountPaise: number; expiresAt: string; note?: string; orderId?: string; expired: boolean;
};
export type VisaEvent = { status: VisaCaseStatus; at: string; note?: string };
export type VisaCase = {
  id: string; offeringId: string; title: string; country: string; status: VisaCaseStatus; createdAt: string;
  quote?: VisaQuote; checklist: VisaItem[]; history: VisaEvent[];
  payments: Array<Pick<MembershipOrder, "status" | "paymentStatus"> & { orderId: string; quoteId: string; amountPaise: number }>;
  canAcceptQuote: boolean; canUpload: boolean; canCancel: boolean;
};
export type StaffVisaCase = VisaCase & { applicantName: string; applicantEmail: string };
export type VisaPricing = { title: string; totalPaise: number; currency: "INR" };
export type VisaOrder = Omit<MembershipOrder, "pricing" | "attemptId"> & {
  pricing: VisaPricing; caseId: string; quoteId: string; canPay: boolean;
};
export type VisaDocumentIntent = { path: string; expiresAt: string };
