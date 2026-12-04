import type { CheckoutPricing, CounsellingPricing, CoursePricing, InternshipPricing, JobPackagePricing, MembershipOrder, ServicePricing,
  StudyAbroadPricing, VisaPricing } from "@tig/contracts";

type Mode = MembershipOrder["mode"];

export type QuoteRow = { _id: string; attemptId: string; pricing: CheckoutPricing; expiresAt: Date };

type PaymentRecord = {
  _id: string; userId: string; mode: Mode; status: MembershipOrder["status"];
  paymentStatus: MembershipOrder["paymentStatus"]; verifyingPaymentId: string | null;
  open: boolean; gatewayOrderId: string | null;
  receipt: NonNullable<MembershipOrder["receipt"]> | null; membershipEndsAt: Date | null;
  refundRequest: { reason: string; requestedAt: string } | null; refundedPaise: number;
  disputeStatus: string | null; disputeId: string | null; disputeUpdatedAt: number | null; createdAt: Date;
};

export type OrderRecord = PaymentRecord & {
  kind: "membership"; attemptId: string; quoteId: string; category: CheckoutPricing["category"];
  pricing: CheckoutPricing; enrollmentId: null;
};

export type CourseOrderRecord = PaymentRecord & {
  kind: "course"; attemptId: null; quoteId: null; category: null;
  pricing: CoursePricing; enrollmentId: string;
};

export type BookingOrderRecord = PaymentRecord & {
  kind: "booking"; bookingId: string; pricing: CounsellingPricing;
};

export type InternshipOrderRecord = PaymentRecord & {
  kind: "internship"; internshipApplicationId: string; pricing: InternshipPricing;
};

export type JobPackageOrderRecord = PaymentRecord & {
  kind: "job_package"; jobPackageId: string; pricing: JobPackagePricing;
};

export type StudyAbroadOrderRecord = PaymentRecord & {
  kind: "study_abroad"; studyAbroadCaseId: string; pricing: StudyAbroadPricing;
};

export type VisaOrderRecord = PaymentRecord & { kind: "education_visa"; educationVisaQuoteId: string; pricing: VisaPricing };
export type ServiceOrderRecord = PaymentRecord & { kind: "service"; serviceRequestId: string; pricing: ServicePricing };

export type PayableOrder = OrderRecord | CourseOrderRecord | BookingOrderRecord | InternshipOrderRecord | JobPackageOrderRecord |
  StudyAbroadOrderRecord | VisaOrderRecord | ServiceOrderRecord;

export type MembershipRow = {
  _id: string; orderId: string; mode: Mode; pricing: CheckoutPricing;
  startsAt: Date; endsAt: Date; status: "active" | "cancelled";
};
