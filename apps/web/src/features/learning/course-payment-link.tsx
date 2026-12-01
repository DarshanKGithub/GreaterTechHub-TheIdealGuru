"use client";

import { minimumCoursePaymentPaise, type CourseOrder, type Enrollment } from "@tig/contracts";
import Link from "@/components/site-link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { buttonClass, linkClass, Notice } from "@/components/account-ui";
import { accountMutation, errorMessage } from "@/lib/auth-api";

export function CoursePaymentLink({ enrollment }: { enrollment: Enrollment }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const path = "/learning/orders";

  async function start() {
    setBusy(true);
    setError("");
    try {
      const order = await accountMutation<CourseOrder>("/course-orders", { enrollmentId: enrollment.id });
      router.push(`${path}/${order.id}`);
    } catch (cause) {
      setError(errorMessage(cause));
      setBusy(false);
    }
  }

  if (enrollment.paymentOrderId) {
    return (
      <Link className={linkClass} href={`${path}/${enrollment.paymentOrderId}`}>
        {enrollment.status === "requested" ? "Continue to payment" : "View payment receipt"}
      </Link>
    );
  }
  if (enrollment.status !== "requested" || (enrollment.pricePaise ?? 0) < minimumCoursePaymentPaise) return null;

  return (
    <div className="space-y-2">
      {error && <Notice message={error} error />}
      <button className={buttonClass} type="button" disabled={busy} onClick={() => void start()}>
        {busy ? "Opening payment…" : "Continue to payment"}
      </button>
    </div>
  );
}
