"use client";

import type { CourseOrder } from "@tig/contracts";
import Link from "@/components/site-link";
import { AccountShell, buttonClass, linkClass, Notice } from "@/components/account-ui";
import { rupees } from "@/features/membership/labels";
import { formatDate, orderStatus } from "@/features/membership/payment-ui";
import { useRazorpayOrder } from "@/features/payments/use-razorpay-order";

export function CourseOrderPage({ id }: { id: string }) {
  const { order, busy, notice, watchPayment, pay, reconcile } =
    useRazorpayOrder<CourseOrder>(`/course-orders/${id}`, (order) => order.pricing.title);

  return (
    <AccountShell title={order?.receipt ? "Course receipt" : "Course payment"}>
      <Link className={`${linkClass} print:hidden`} href="/learning/my">My learning</Link>
      {notice && <Notice {...notice} />}
      {!order && !notice && <p role="status">Loading your order…</p>}
      {order && (
        <>
          <div className="space-y-2 rounded-xl border border-slate-200 p-4">
            <h2 className="break-words text-lg font-semibold">{order.pricing.title}</h2>
            <p className="font-semibold">{rupees(order.pricing.totalPaise)}</p>
            <p className="break-all text-sm text-slate-700">{order.orderNumber}</p>
            <p className="text-sm text-slate-700">{orderStatus(order)}{order.mode === "test" && " · Test mode"}</p>
          </div>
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
                {order.canOpenLessons && (order.pricing.talentHunt
                  ? <Link className={buttonClass} href={`/learning/my/${order.enrollmentId}/assessments`}>Open Talent Hunt</Link>
                  : <Link className={buttonClass} href={`/learning/my/${order.enrollmentId}`}>Open lessons</Link>)}
                <button className={linkClass} type="button" onClick={() => window.print()}>Print receipt</button>
                <button className={linkClass} type="button" disabled={busy} onClick={() => void reconcile()}>Check payment status</button>
              </div>
            </>
          )}
        </>
      )}
    </AccountShell>
  );
}
