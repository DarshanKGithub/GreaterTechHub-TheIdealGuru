"use client";

import type { MembershipOrder, MembershipQuote } from "@tig/contracts";
import Link from "@/components/site-link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AccountShell, buttonClass, linkClass, Notice } from "@/components/account-ui";
import { accountMutation, ApiRequestError, errorMessage } from "@/lib/auth-api";
import { formatDate, PriceSummary } from "./payment-ui";

export function MembershipCheckout({ attemptId }: { attemptId: string }) {
  const router = useRouter();
  const [quote, setQuote] = useState<MembershipQuote>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let mounted = true;
    accountMutation<MembershipQuote>("/quotes", { attemptId })
      .then((quote) => { if (mounted) setQuote(quote); })
      .catch((cause: unknown) => {
        if (!mounted) return;
        if (cause instanceof ApiRequestError && cause.status === 401) router.replace("/login");
        else setError(errorMessage(cause));
      });
    return () => { mounted = false; };
  }, [attemptId, router]);

  async function continueCheckout() {
    if (!quote || pending) return;
    setPending(true);
    setError("");
    try {
      const order = await accountMutation<MembershipOrder>("/orders", { quoteId: quote.id });
      router.push(`/membership/orders/${order.id}`);
    } catch (cause) {
      setError(errorMessage(cause));
      if (cause instanceof ApiRequestError && cause.code === "QUOTE_EXPIRED") {
        try {
          setQuote(await accountMutation<MembershipQuote>("/quotes", { attemptId }));
          setError("Your quote expired. Review the refreshed price and continue again.");
        } catch (refreshError) {
          setError(errorMessage(refreshError));
        }
      }
      setPending(false);
    }
  }

  return (
    <AccountShell title="Membership checkout">
      <div className="flex flex-wrap gap-4 text-sm">
        <Link className={linkClass} href={`/membership/exam/${attemptId}`}>Exam result</Link>
        <Link className={linkClass} href="/membership/orders">Memberships and orders</Link>
      </div>
      {error && <Notice message={error} error />}
      {!quote && !error && <p role="status">Preparing your price…</p>}
      {quote && (
        <>
          <PriceSummary pricing={quote.pricing} />
          <p className="text-sm text-slate-600">Quote valid until {formatDate(quote.expiresAt)}.</p>
          <button className={buttonClass} type="button" disabled={pending} onClick={() => void continueCheckout()}>
            {pending ? "Opening order…" : "Continue to payment"}
          </button>
        </>
      )}
    </AccountShell>
  );
}
