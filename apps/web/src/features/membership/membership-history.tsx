"use client";

import type { Membership, MembershipOrder } from "@tig/contracts";
import Link from "@/components/site-link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AccountShell, linkClass, Notice } from "@/components/account-ui";
import { accountGet, ApiRequestError, errorMessage } from "@/lib/auth-api";
import { categoryLabels, rupees } from "./labels";
import { formatDate, orderStatus } from "./payment-ui";

export function MembershipHistory() {
  const router = useRouter();
  const [data, setData] = useState<{ memberships: Membership[]; orders: MembershipOrder[] }>();
  const [error, setError] = useState("");

  useEffect(() => {
    let mounted = true;
    Promise.all([accountGet<Membership[]>("/me/memberships"), accountGet<MembershipOrder[]>("/me/orders")])
      .then(([memberships, orders]) => { if (mounted) setData({ memberships, orders }); })
      .catch((cause: unknown) => {
        if (!mounted) return;
        if (cause instanceof ApiRequestError && cause.status === 401) router.replace("/login");
        else setError(errorMessage(cause));
      });
    return () => { mounted = false; };
  }, [router]);

  return (
    <AccountShell title="Memberships and orders" wide>
      <div className="flex flex-wrap gap-4 text-sm">
        <Link className={linkClass} href="/dashboard">My account</Link>
        <Link className={linkClass} href="/membership/exam">Membership exam</Link>
      </div>
      {error && <Notice error message={error} />}
      {!data && !error && <p role="status">Loading memberships and orders…</p>}
      {data && (
        <>
          <section className="space-y-3">
            <h2 className="text-xl font-semibold">Memberships</h2>
            {!data.memberships.length && <p className="text-sm text-slate-600">You do not have a membership yet.</p>}
            <ul className="space-y-3">
              {data.memberships.map((member) => (
                <li key={member.id} className="space-y-1 rounded-xl border border-slate-200 p-4">
                  <p className="font-semibold">{categoryLabels[member.pricing.category]} membership</p>
                  <p className="text-sm capitalize text-slate-600">{member.status}{member.mode === "test" && " · Test mode"}</p>
                  <p className="text-sm text-slate-600">{formatDate(member.startsAt)} to {formatDate(member.endsAt)}</p>
                  <Link className={`${linkClass} text-sm`} href={`/membership/orders/${member.orderId}`}>View receipt</Link>
                </li>
              ))}
            </ul>
          </section>
          <section className="space-y-3 border-t border-slate-200 pt-5">
            <h2 className="text-xl font-semibold">Orders</h2>
            {!data.orders.length && <p className="text-sm text-slate-600">You do not have any orders yet.</p>}
            <ul className="space-y-3">
              {data.orders.map((order) => (
                <li key={order.id} className="space-y-1 rounded-xl border border-slate-200 p-4 text-sm">
                  <p className="font-semibold">{categoryLabels[order.pricing.category]} · {rupees(order.pricing.totalPaise)}</p>
                  <p className="text-slate-600">{orderStatus(order)}{order.mode === "test" && " · Test mode"}</p>
                  <Link className={linkClass} href={`/membership/orders/${order.id}`}>View order</Link>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </AccountShell>
  );
}
