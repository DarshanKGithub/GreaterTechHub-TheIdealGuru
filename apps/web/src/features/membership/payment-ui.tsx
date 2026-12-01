import type { CheckoutPricing, MembershipOrder } from "@tig/contracts";
import { categoryLabels, rupees } from "./labels";

const statuses: Record<MembershipOrder["status"], string> = {
  pending: "Payment pending", fulfilled: "Paid", refund_pending: "Refund requested",
  partially_refunded: "Partially refunded", refunded: "Refunded",
};

export function orderStatus(order: Pick<MembershipOrder, "status" | "paymentStatus">) {
  if (order.status === "pending" && order.paymentStatus === "verifying") return "Payment confirmation pending";
  if (order.status === "pending" && order.paymentStatus === "failed") return "Payment failed";
  return statuses[order.status];
}

export const formatDate = (value: string) => new Date(value).toLocaleString("en-IN", {
  dateStyle: "medium", timeStyle: "short",
});

export function PriceSummary({ pricing }: { pricing: CheckoutPricing }) {
  return (
    <div className="space-y-3 rounded-xl border border-slate-200 p-4">
      <h2 className="text-lg font-semibold">{categoryLabels[pricing.category]} membership</h2>
      <dl className="space-y-2 text-sm">
        <div className="flex justify-between gap-4"><dt>Standard price per {pricing.billingPeriod}</dt><dd>{rupees(pricing.basePricePaise)}</dd></div>
        <div className="flex justify-between gap-4"><dt>Exam discount ({pricing.discountPercent}%)</dt><dd>{rupees(pricing.discountAmountPaise)}</dd></div>
        <div className="flex justify-between gap-4 border-t border-slate-200 pt-2 font-semibold"><dt>Total</dt><dd>{rupees(pricing.totalPaise)}</dd></div>
      </dl>
    </div>
  );
}
