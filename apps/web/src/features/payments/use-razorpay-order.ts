"use client";

import type { MembershipOrder, RazorpayCheckout, RazorpayConfirmation } from "@tig/contracts";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { accountGet, accountMutation, ApiRequestError, errorMessage } from "@/lib/auth-api";
import { loadRazorpay } from "./razorpay-checkout";

export function useRazorpayOrder<Order extends Pick<MembershipOrder, "status" | "paymentStatus">>(
  path: string, description: (order: Order) => string,
) {
  const router = useRouter();
  const [order, setOrder] = useState<Order>();
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [notice, setNotice] = useState<{ message: string; error?: boolean }>();

  const fetchingError = useCallback((cause: unknown) => {
    if (cause instanceof ApiRequestError && cause.status === 401) router.replace("/login");
    else setNotice({ message: errorMessage(cause), error: true });
  }, [router]);

  useEffect(() => {
    let mounted = true;
    accountGet<Order>(path).then((order) => { if (mounted) setOrder(order); })
      .catch((cause: unknown) => { if (mounted) fetchingError(cause); });
    return () => { mounted = false; };
  }, [path, fetchingError]);

  const watchPayment = order?.status === "pending" && (waiting || order.paymentStatus === "verifying");
  const pollPayment = watchPayment && !busy;
  useEffect(() => {
    if (!pollPayment) return;
    let mounted = true;
    let polls = 0;
    const timer = window.setInterval(() => {
      if (++polls === 12) window.clearInterval(timer);
      void accountGet<Order>(path).then((current) => {
        if (mounted && (current.status !== "pending" || current.paymentStatus === "failed")) {
          setOrder(current);
          setWaiting(false);
          setNotice(undefined);
        }
      }).catch(() => { /* The customer can still use Check payment status. */ });
    }, 2500);
    return () => { mounted = false; window.clearInterval(timer); };
  }, [path, pollPayment]);

  async function confirm(confirmation: RazorpayConfirmation) {
    setWaiting(true);
    setNotice(undefined);
    try {
      const current = await accountMutation<Order>(`${path}/payment/verify`, confirmation);
      setOrder(current);
      setWaiting(current.status === "pending" && current.paymentStatus === "verifying");
    } catch (cause) {
      fetchingError(cause);
    } finally {
      setBusy(false);
    }
  }

  async function pay() {
    if (!order || busy) return;
    setBusy(true);
    setNotice(undefined);
    try {
      const options = await accountMutation<RazorpayCheckout>(`${path}/payment`, {});
      const Razorpay = await loadRazorpay();
      let confirmed = false;
      const checkout = new Razorpay({
        key: options.keyId, amount: options.amountPaise, currency: options.currency, order_id: options.orderId,
        name: "The Ideal Guru", description: description(order),
        handler: (confirmation) => { confirmed = true; void confirm(confirmation); },
        modal: { ondismiss: () => {
          if (confirmed) return;
          setBusy(false);
          setNotice((prior) => prior ?? { message: "Checkout closed. You can check the payment status or try again." });
        } },
      });
      checkout.on("payment.failed", () => {
        setNotice({ message: "Razorpay reported a failed attempt. You can retry from checkout or check the order status.", error: true });
      });
      checkout.open();
    } catch (cause) {
      if (cause instanceof ApiRequestError && cause.code === "PAYMENT_IN_PROGRESS") setWaiting(true);
      if (cause instanceof Error && !(cause instanceof ApiRequestError)) {
        setNotice({ message: "Razorpay Checkout could not be opened. Try again.", error: true });
      } else fetchingError(cause);
      setBusy(false);
    }
  }

  async function reconcile() {
    setBusy(true);
    setNotice(undefined);
    try {
      const current = await accountMutation<Order>(`${path}/payment/reconcile`, {});
      setOrder(current);
      setWaiting(current.status === "pending" && current.paymentStatus === "verifying");
      if (current.status === "pending" && current.paymentStatus !== "verifying") {
        setNotice({ message: current.paymentStatus === "failed" ? "Razorpay reported a failed payment. You can try again." : "No captured payment was found for this order." });
      }
    } catch (cause) {
      fetchingError(cause);
    } finally {
      setBusy(false);
    }
  }

  return { order, setOrder, busy, setBusy, notice, setNotice, fetchingError, watchPayment, pay, reconcile };
}
