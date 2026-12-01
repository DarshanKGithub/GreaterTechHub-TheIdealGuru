"use client";

import type { ExamAttemptSummary, ExamSummary, MembershipExams, MembershipPlans } from "@tig/contracts";
import Link from "@/components/site-link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AccountShell, buttonClass, linkClass, Notice } from "@/components/account-ui";
import { accountGet, accountMutation, ApiRequestError, errorMessage } from "@/lib/auth-api";
import { categoryLabels, rupees } from "./labels";

function attemptLink(attempt: ExamAttemptSummary) {
  return attempt.status === "started" ? "Resume exam" : attempt.status === "graded" ? "View result" : "View expired attempt";
}

export function ExamSelection() {
  const router = useRouter();
  const [data, setData] = useState<MembershipExams & MembershipPlans>();
  const [confirmation, setConfirmation] = useState<ExamSummary>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let mounted = true;
    Promise.all([accountGet<MembershipExams>("/exams"), accountGet<MembershipPlans>("/plans")])
      .then(([exams, plans]) => { if (mounted) setData({ ...exams, ...plans }); })
      .catch((cause: unknown) => {
        if (!mounted) return;
        if (cause instanceof ApiRequestError && cause.status === 401) router.replace("/login");
        else setError(errorMessage(cause));
      });
    return () => { mounted = false; };
  }, [router]);

  async function start(exam: ExamSummary) {
    setError("");
    setPending(true);
    try {
      const attempt = await accountMutation<ExamAttemptSummary>(`/exams/${exam.id}/attempts`, {});
      router.push(`/membership/exam/${attempt.id}`);
    } catch (cause) {
      if (cause instanceof ApiRequestError && cause.status === 401) router.replace("/login");
      else setError(errorMessage(cause));
      setPending(false);
    }
  }

  return (
    <AccountShell title="Membership exam" wide>
      <Link className={linkClass} href="/dashboard/settings">Account settings</Link>
      {error && <Notice error message={error} />}
      {!data && !error && <p role="status">Loading membership exams…</p>}
      {data && (
        <>
          {data.exams.length > 0
            ? <p className="text-slate-600">Choose a membership track. Your score determines your discount on that plan.</p>
            : <p className="text-slate-600">There are currently no exams open for new attempts.</p>}
          <div className="grid gap-4 sm:grid-cols-2">
            {data.exams.map((exam) => {
              const plan = data.plans.find(({ category }) => category === exam.category);
              const attempt = data.currentAttempts.find((item) => item.exam.id === exam.id);
              return (
                <section id={exam.category} className="space-y-3 rounded-xl border border-slate-200 p-5" key={exam.id}>
                  <h2 className="text-xl font-semibold">{categoryLabels[exam.category]} membership</h2>
                  {plan && <p className="text-2xl font-semibold">{rupees(plan.basePricePaise)} <span className="text-sm font-normal text-slate-600">per {plan.billingPeriod}</span></p>}
                  <p className="text-sm text-slate-600">{exam.questionCount} questions · {exam.durationMinutes} minutes{exam.practice && " · Practice"}</p>
                  {attempt ? (
                    <Link className={linkClass} href={`/membership/exam/${attempt.id}`}>{attemptLink(attempt)}</Link>
                  ) : exam.acceptingNewAttempts === false ? (
                    <p className="font-medium">New attempts are paused.</p>
                  ) : (
                    <button type="button" className={buttonClass} disabled={pending}
                      onClick={() => { setConfirmation(exam); setError(""); }}>
                      Choose {categoryLabels[exam.category].toLowerCase()}
                    </button>
                  )}
                </section>
              );
            })}
          </div>
          {confirmation && (
            <section className="space-y-3 rounded-xl bg-brand-50 p-5" aria-labelledby="exam-confirmation">
              <h2 className="font-semibold" id="exam-confirmation">Start the {categoryLabels[confirmation.category].toLowerCase()} exam?</h2>
              <p className="text-sm text-slate-700">
                The {confirmation.durationMinutes}-minute timer starts when you confirm and keeps running if you leave the page. Submit before time runs out. You have one attempt for this exam version.
              </p>
              <div className="flex flex-wrap gap-4">
                <button type="button" className={buttonClass} disabled={pending} onClick={() => void start(confirmation)}>
                  {pending ? "Starting…" : "Start timed exam"}
                </button>
                <button type="button" className={linkClass} disabled={pending} onClick={() => setConfirmation(undefined)}>Cancel</button>
              </div>
            </section>
          )}
          {data.previousAttempts.length > 0 && (
            <section className="space-y-3 border-t border-slate-200 pt-5">
              <h2 className="text-lg font-semibold">Previous exam versions</h2>
              <ul className="space-y-2 text-sm">
                {data.previousAttempts.map((attempt) => (
                  <li key={attempt.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                    <span>{categoryLabels[attempt.exam.category]}{attempt.exam.practice ? " practice" : ""} · version {attempt.exam.version}</span>
                    <Link className={linkClass} href={`/membership/exam/${attempt.id}`}>{attemptLink(attempt)}</Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section className="space-y-3 border-t border-slate-200 pt-5">
            <h2 className="text-lg font-semibold">Score-based discounts</h2>
            <p className="text-sm text-slate-600">Your score earns the highest discount you qualify for.</p>
            <table className="w-full max-w-sm text-left text-sm">
              <thead className="text-slate-600"><tr><th scope="col" className="py-2">Minimum score</th><th scope="col">Discount</th></tr></thead>
              <tbody>
                {data.discountTiers.map((tier) => (
                  <tr key={tier.minimumScorePercent} className="border-t border-slate-100 tabular-nums">
                    <td className="py-2">{tier.minimumScorePercent}%</td><td>{tier.discountPercent}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </AccountShell>
  );
}
