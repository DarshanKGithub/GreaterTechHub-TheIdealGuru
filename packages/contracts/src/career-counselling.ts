import type { MembershipOrder } from "./index.js";

export const counsellingOptions = {
  "career-group": { label: "Career group counselling", pricePaise: 100_000, group: true },
  "career-personal": { label: "Personal career counselling", pricePaise: 200_000, group: false },
  "parents-group": { label: "Parents group counselling", pricePaise: 100_000, group: true },
  "parents-personal": { label: "Personal counselling for parents", pricePaise: 200_000, group: false },
  "face-to-face": { label: "Face-to-face counselling", pricePaise: 400_000, group: false },
} as const;

export type CounsellingOption = keyof typeof counsellingOptions;
export type Counsellor = { id: string; name: string; credentials: string; verified: boolean };
export type CounsellingOffering = {
  id: string; title: string; description: string; option: CounsellingOption;
  counsellor: Counsellor; status: "draft" | "published" | "archived";
};
export type CounsellingSlot = {
  id: string; offeringId: string; startsAt: string; endsAt: string; capacity: number; available: number;
};
export type CounsellingDetail = CounsellingOffering & { slots: CounsellingSlot[] };
export type BookingStatus = "held" | "confirmed" | "cancelled" | "expired" | "completed";
export type CounsellingBooking = {
  id: string; orderId: string; title: string; counsellorName: string; startsAt: string; endsAt: string;
  expiresAt: string; status: BookingStatus; canCancel: boolean; appointmentDetails?: string;
};
export type StaffCounsellingBooking = CounsellingBooking & { customerName: string; customerEmail: string; canComplete: boolean };
export type CounsellingPricing = {
  title: string; currency: "INR"; totalPaise: number;
};
export type CounsellingOrder = Omit<MembershipOrder, "attemptId" | "pricing"> & {
  pricing: CounsellingPricing; booking: CounsellingBooking;
};
