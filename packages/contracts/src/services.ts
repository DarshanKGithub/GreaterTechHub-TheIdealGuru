import type { MembershipOrder } from "./index.js";

type ServiceOption = { label: string; pricePaise?: number; days?: number; months?: number };
type ServiceDefinition = { title: string; options: Record<string, ServiceOption>; needsQuote?: boolean; verifiedPartner?: boolean };

export const serviceCatalog = {
  "medical-counselling": { title: "Medical Counselling", verifiedPartner: true, options: {
    personal: { label: "Personal medical counselling", pricePaise: 100_000 },
    group: { label: "Group medical counselling" },
  } },
  events: { title: "Events", options: { ticket: { label: "Event ticket" } } },
  "yoga-and-meditation": { title: "Yoga and Meditation", options: {
    yearly: { label: "365 days", pricePaise: 1_500_000, days: 365 },
    halfYear: { label: "6 months", pricePaise: 1_200_000, months: 6 },
    quarter: { label: "3 months", pricePaise: 1_100_000, months: 3 },
    short: { label: "45 days", pricePaise: 1_000_000, days: 45 },
  } },
  "healing-and-mental-health": { title: "Healing and Mental Health", verifiedPartner: true, options: {
    monthly: { label: "30 days", pricePaise: 450_000, days: 30 },
    quarter: { label: "3 months", pricePaise: 550_000, months: 3 },
    custom: { label: "Custom package", pricePaise: 650_000 },
  } },
  travel: { title: "Travel", needsQuote: true, verifiedPartner: true, options: {
    car: { label: "Car", pricePaise: 100_000 }, traveller: { label: "Traveller", pricePaise: 100_000 },
    bus: { label: "Bus", pricePaise: 100_000 }, bike: { label: "Bike", pricePaise: 100_000 },
  } },
  hotels: { title: "Hotels", needsQuote: true, verifiedPartner: true, options: {
    stay: { label: "Hotel booking", pricePaise: 100_000 },
  } },
  "bank-loans": { title: "Bank Loans", needsQuote: true, verifiedPartner: true, options: {
    referral: { label: "Lender referral", pricePaise: 500_000 },
  } },
  hospitals: { title: "Hospital Membership", verifiedPartner: true, options: {
    annual: { label: "Annual membership", pricePaise: 1_500_000, months: 12 },
  } },
  "product-selling": { title: "iPhone Store", options: { iphone: { label: "iPhone" } } },
} satisfies Record<string, ServiceDefinition>;

export type ServiceKind = keyof typeof serviceCatalog;
export const serviceKinds = Object.keys(serviceCatalog) as ServiceKind[];
export function serviceDefinition(kind: ServiceKind): ServiceDefinition { return serviceCatalog[kind]; }

export const eventServiceFeePaise = 20_000;
export const hospitalDiscountPercent = 10;

export type ServiceOfferingDraft = {
  kind: ServiceKind; option: string; title: string; description: string;
  location?: string; partner?: string; partnerVerified?: boolean; partnerUrl?: string;
  startsAt?: string; capacity?: number; basePaise?: number; sku?: string; durationDays?: number;
};
export type ServiceOffering = Omit<ServiceOfferingDraft, "basePaise"> & {
  id: string; basePaise: number; status: "draft" | "published" | "archived";
};

export type ServiceRequestInput = {
  offeringId: string; quantity: number; consent: boolean;
  from?: string; destination?: string; startsOn?: string; endsOn?: string; guests?: number; shippingAddress?: string;
};
export type ServiceRequestStatus = "requested" | "quoted" | "held" | "active" | "completed" | "shipped" | "return_requested" | "cancelled" | "refunded";
export type ServicePricing = {
  title: string; currency: "INR"; basePaise: number; partnerPaise: number; feePaise: number; discountPaise: number; totalPaise: number;
};
export type ServiceQuote = { revision: number; partnerPaise: number; feePaise: number; note?: string };
export type ServiceRequest = {
  id: string; offeringId: string; kind: ServiceKind; title: string; quantity: number; basePaise: number;
  status: ServiceRequestStatus; createdAt: string; startsAt?: string; holdUntil?: string; validUntil?: string;
  details: Omit<ServiceRequestInput, "offeringId" | "quantity" | "consent">;
  quote?: ServiceQuote; orderId?: string; code?: string; tracking?: string; partnerUrl?: string; customerEmail?: string;
};
export type ServiceOrder = Pick<MembershipOrder, "id" | "mode" | "status" | "paymentStatus" | "receipt" | "refundedPaise"> & {
  pricing: ServicePricing; serviceRequest: ServiceRequest; canPay: boolean;
};
export type ServiceOffer = {
  id: string; title: string; description: string; code: string; kind: ServiceKind;
  percent: number; expiresAt: string; maxUses: number; status: "draft" | "published" | "archived";
};
export type ServiceSession = { id: string; offeringId: string; startsAt: string; location: string };
