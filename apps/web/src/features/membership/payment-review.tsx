"use client";

import type { MembershipOrder } from "@tig/contracts";
import Link from "@/components/site-link";
import { useEffect, useState } from "react";
import { AccountShell, linkClass, Notice } from "@/components/account-ui";
import { accountGet, errorMessage } from "@/lib/auth-api";
import { rupees } from "./labels";
import { orderStatus } from "./payment-ui";

type ReviewOrder = Omit<MembershipOrder, "pricing" | "attemptId"> & {
  pricing: { totalPaise: number; title?: string }; refundReason?: string; disputeId?: string;
};

export function PaymentReview() {
  const [orders, setOrders] = useState<ReviewOrder[]>();
  const [error, setError] = useState("");
  useEffect(() => {
    let mounted = true;
    accountGet<ReviewOrder[]>("/finance/payment-review").then((orders) => { if (mounted) setOrders(orders); })
      .catch((cause: unknown) => { if (mounted) setError(errorMessage(cause)); });
    return () => { mounted = false; };
  }, []);

  return (
    <AccountShell title="Payment review" wide>
      <Link className={linkClass} href="/dashboard">My account</Link>
      {error && <Notice error message={error} />}
      {!orders && !error && <p role="status">Loading payment review…</p>}
      {orders?.length === 0 && <p className="text-sm text-slate-600">There are no refund requests or disputes to review.</p>}
      <ul className="space-y-3">
        {orders?.map((order) => (
          <li className="space-y-2 rounded-xl border border-slate-200 p-4 text-sm" key={order.id}>
            <p className="break-all font-semibold">{order.orderNumber}</p>
            {order.pricing.title && <p className="break-words">{order.pricing.title}</p>}
            <p>{orderStatus(order)} · {rupees(order.pricing.totalPaise)}{order.mode === "test" && " · Test mode"}</p>
            {order.receipt && <p>Payment {order.receipt.paymentId}</p>}
            {order.refundReason && <p>Refund reason · {order.refundReason}</p>}
            {order.disputeId && <p>Dispute {order.disputeId} · {order.disputeStatus}</p>}
          </li>
        ))}
      </ul>
    </AccountShell>
  );
}
