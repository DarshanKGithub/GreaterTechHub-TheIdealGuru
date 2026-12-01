"use client";

import type { MembershipOrder } from "@tig/contracts";
import Link from "@/components/site-link";
import { useState, type FormEvent } from "react";
import { AccountShell, buttonClass, fieldClass, linkClass, Notice } from "@/components/account-ui";
import { accountMutation } from "@/lib/auth-api";
import { categoryLabels, rupees } from "./labels";
import { formatDate, orderStatus, PriceSummary } from "./payment-ui";
import { useRazorpayOrder } from "@/features/payments/use-razorpay-order";

export function MembershipOrderPage({ orderId }: { orderId: string }) {
  const [requestingRefund, setRequestingRefund] = useState(false);
  const path = `/orders/${encodeURIComponent(orderId)}`;
  const { order, setOrder, busy, setBusy, notice, setNotice, fetchingError, watchPayment, pay, reconcile } =
    useRazorpayOrder<MembershipOrder>(path, (order) => `${categoryLabels[order.pricing.category]} membership`);

  async function requestRefund(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = new FormData(event.currentTarget).get("reason");
    setBusy(true);
    setNotice(undefined);
    try {
      setOrder(await accountMutation<MembershipOrder>(`${path}/refund-requests`, { reason }));
      setRequestingRefund(false);
      setNotice({ message: "Your refund request is pending review." });
    } catch (cause) {
      fetchingError(cause);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AccountShell title={order?.receipt ? "Membership receipt" : "Membership payment"}>
      <Link className={`${linkClass} print:hidden`} href="/membership/orders">Memberships and orders</Link>
      {notice && <Notice {...notice} />}
      {!order && !notice && <p role="status">Loading your order…</p>}
      {order && (
        <>
          <div className="text-sm text-slate-700">
            <p className="break-all font-medium">{order.orderNumber}</p>
            <p>{orderStatus(order)}{order.mode === "test" && " · Test mode"}</p>
          </div>
          <PriceSummary pricing={order.pricing} />
          {order.status === "pending" && (
            <div className="space-y-4">
              {watchPayment && <p role="status" className="text-sm text-slate-600">Waiting for Razorpay to confirm payment.</p>}
              <div className="flex flex-wrap items-center gap-4">
                {!watchPayment && (
                  <button className={buttonClass} type="button" disabled={busy} onClick={() => void pay()}>Pay with Razorpay</button>
                )}
                <button className={linkClass} type="button" disabled={busy} onClick={() => void reconcile()}>Check payment status</button>
              </div>
            </div>
          )}
          {order.receipt && (
            <>
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between gap-4"><dt>Payment reference</dt><dd className="break-all">{order.receipt.paymentId}</dd></div>
                <div className="flex justify-between gap-4"><dt>Payment recorded</dt><dd>{formatDate(order.receipt.paidAt)}</dd></div>
                {order.refundedPaise > 0 && <div className="flex justify-between gap-4"><dt>Refunded</dt><dd>{rupees(order.refundedPaise)}</dd></div>}
                {order.disputeStatus && <div className="flex justify-between gap-4"><dt>Payment dispute</dt><dd>{order.disputeStatus.replaceAll("_", " ")}</dd></div>}
              </dl>
              <div className="flex flex-wrap items-center gap-4 print:hidden">
                {order.status !== "refunded" && <Link className={linkClass} href="/resumes">Resume builder</Link>}
                <button className={linkClass} type="button" onClick={() => window.print()}>Print receipt</button>
                <button className={linkClass} type="button" disabled={busy} onClick={() => void reconcile()}>Check payment status</button>
                {!order.refundRequestedAt && order.status !== "refunded" && !requestingRefund && (
                  <button className={linkClass} type="button" disabled={busy} onClick={() => setRequestingRefund(true)}>Request refund</button>
                )}
              </div>
              {requestingRefund && (
                <form className="space-y-3 print:hidden" onSubmit={requestRefund}>
                  <label className="block text-sm font-medium">Reason for refund
                    <textarea name="reason" className={fieldClass} minLength={5} maxLength={300} rows={3} required />
                  </label>
                  <div className="flex items-center gap-4">
                    <button className={buttonClass} disabled={busy}>Submit request</button>
                    <button className={linkClass} type="button" disabled={busy} onClick={() => setRequestingRefund(false)}>Cancel</button>
                  </div>
                </form>
              )}
            </>
          )}
        </>
      )}
    </AccountShell>
  );
}
