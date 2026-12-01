"use client";

import type { MemberOnboarding } from "@tig/contracts";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AccountShell, buttonClass, Notice } from "@/components/account-ui";
import { accountGet, ApiRequestError, errorMessage } from "@/lib/auth-api";

function destination(progress: MemberOnboarding) {
  switch (progress.step) {
    case "exam":
      return progress.attemptId ? `/membership/exam/${progress.attemptId}` : "/membership/exam";
    case "payment":
      return "orderId" in progress
        ? `/membership/orders/${progress.orderId}`
        : `/membership/checkout/${progress.attemptId}`;
    case "resume":
      return progress.resumeId ? `/resumes/${progress.resumeId}` : "/resumes";
    case "dashboard":
      return progress.workspace === "teacher" ? "/teacher" : "/dashboard";
  }
}

export function OnboardingRedirect() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let current = true;
    accountGet<MemberOnboarding>("/me/onboarding")
      .then((progress) => { if (current) router.replace(destination(progress)); })
      .catch((cause: unknown) => {
        if (!current) return;
        if (cause instanceof ApiRequestError && cause.status === 401) router.replace("/login");
        else setError(errorMessage(cause));
      });
    return () => { current = false; };
  }, [router, retry]);

  return (
    <AccountShell title="Opening your account">
      {error ? <>
        <Notice message={error} error />
        <button className={buttonClass} type="button" onClick={() => {
          setError("");
          setRetry((value) => value + 1);
        }}>Try again</button>
      </> : <p role="status">Checking your membership and resume.</p>}
    </AccountShell>
  );
}
