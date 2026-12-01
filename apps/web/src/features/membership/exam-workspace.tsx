"use client";

import type { ExamAnswer, ExamAttempt, ExamResult, SavedExamAnswers } from "@tig/contracts";
import Link from "@/components/site-link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AccountShell, buttonClass, linkClass, Notice } from "@/components/account-ui";
import { accountGet, accountMutation, ApiRequestError, errorMessage } from "@/lib/auth-api";
import { categoryLabels, rupees } from "./labels";

type AttemptState = { attempt: ExamAttempt; receivedAt: number };

function Result({ result }: { result: ExamResult }) {
  const { pricing } = result;
  return (
    <div className="space-y-5">
      {result.practice && <Notice message="This practice result shows an example discount." />}
      <dl className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 p-4">
          <dt className="text-sm text-slate-600">Score</dt>
          <dd className="mt-1 text-3xl font-semibold">{result.scorePercent}%</dd>
          <dd className="mt-1 text-sm text-slate-600">{result.correctCount} of {result.questionCount} correct</dd>
        </div>
        <div className="rounded-xl border border-slate-200 p-4">
          <dt className="text-sm text-slate-600">Discount</dt>
          <dd className="mt-1 text-3xl font-semibold">{result.discountPercent}%</dd>
          <dd className="mt-1 text-sm text-slate-600">Qualifying score {result.minimumScorePercent}%</dd>
        </div>
        <div className="rounded-xl border border-brand-200 bg-brand-50 p-4">
          <dt className="text-sm text-slate-600">{result.practice ? "Example membership price" : "Membership price"}</dt>
          <dd className="mt-1 text-3xl font-semibold">{rupees(pricing.totalPaise)}</dd>
          <dd className="mt-1 text-sm text-slate-600">Per {pricing.billingPeriod}</dd>
        </div>
      </dl>
      <dl className="max-w-sm space-y-2 text-sm">
        <div className="flex justify-between gap-4"><dt>Standard price</dt><dd>{rupees(pricing.basePricePaise)}</dd></div>
        <div className="flex justify-between gap-4"><dt>You save</dt><dd>{rupees(pricing.discountAmountPaise)}</dd></div>
      </dl>
    </div>
  );
}

export function ExamWorkspace({ id }: { id: string }) {
  const router = useRouter();
  const [state, setState] = useState<AttemptState>();
  const [tick, setTick] = useState(0);
  const [position, setPosition] = useState(0);
  const [pending, setPending] = useState<"saving" | "submitting">();
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  const attempt = state?.attempt;
  const active = attempt?.status === "started" ? attempt : undefined;
  const path = `/attempts/${encodeURIComponent(id)}`;

  const handleError = useCallback((cause: unknown) => {
    if (cause instanceof ApiRequestError && cause.status === 401) router.replace("/login");
    else setError(errorMessage(cause));
  }, [router]);

  const fetchAttempt = useCallback(() => accountGet<ExamAttempt>(path), [path]);
  const receive = useCallback((attempt: ExamAttempt) => {
    const receivedAt = performance.now();
    setState({ attempt, receivedAt });
  }, []);

  useEffect(() => {
    let current = true;
    fetchAttempt().then((attempt) => { if (current) receive(attempt); })
      .catch((cause: unknown) => { if (current) handleError(cause); });
    return () => { current = false; };
  }, [fetchAttempt, receive, handleError]);

  const ticking = Boolean(active);
  useEffect(() => {
    if (!ticking) return;
    const timer = window.setInterval(() => setTick(performance.now()), 250);
    return () => window.clearInterval(timer);
  }, [ticking]);

  const remaining = active && state ? Math.max(0, Math.ceil((
    Date.parse(active.expiresAt) - Date.parse(active.serverTime) - Math.max(0, tick - state.receivedAt)
  ) / 1000)) : 0;
  const deadlineReached = Boolean(active) && remaining === 0;
  useEffect(() => {
    if (deadlineReached && !pending) void fetchAttempt().then(receive).catch(handleError);
  }, [deadlineReached, pending, fetchAttempt, receive, handleError]);

  async function handleWriteError(cause: unknown) {
    handleError(cause);
    if (cause instanceof ApiRequestError &&
      ["ATTEMPT_CHANGED", "ATTEMPT_EXPIRED", "ATTEMPT_FINALIZED"].includes(cause.code)) {
      setConfirm(false);
      await fetchAttempt().then(receive).catch(handleError);
    }
  }

  async function answer(questionId: string, optionId?: string) {
    if (!active || pending || deadlineReached) return;
    const answers: ExamAnswer[] = active.answers.filter((entry) => entry.questionId !== questionId);
    if (optionId) answers.push({ questionId, optionId });
    setError("");
    setPending("saving");
    try {
      const saved = await accountMutation<SavedExamAnswers>(`${path}/answers`, { answers, revision: active.revision }, "PATCH");
      receive({ ...active, ...saved });
    } catch (cause) {
      await handleWriteError(cause);
    } finally {
      setPending(undefined);
    }
  }

  async function submit() {
    if (!active || pending || deadlineReached) return;
    setError("");
    setPending("submitting");
    try {
      const result = await accountMutation<ExamResult>(`${path}/submit`, { revision: active.revision });
      receive({
        id: active.id, exam: active.exam, startedAt: active.startedAt, expiresAt: active.expiresAt,
        serverTime: result.finalizedAt, status: "graded", result,
      });
    } catch (cause) {
      await handleWriteError(cause);
    } finally {
      setPending(undefined);
    }
  }

  const question = active?.questions[position];
  const selected = active?.answers.find(({ questionId }) => questionId === question?.id)?.optionId;
  const title = !attempt ? "Membership exam"
    : `${categoryLabels[attempt.exam.category]} ${attempt.status === "graded" ? "exam result" : "membership exam"}`;

  return (
    <AccountShell title={title} wide>
      <Link className={linkClass} href="/membership/exam">Membership exams</Link>
      {error && <Notice error message={error} />}
      {!attempt && !error && <p role="status">Loading your attempt…</p>}
      {attempt?.status === "graded" && (
        <>
          <Result result={attempt.result} />
          {!attempt.result.practice && (
            <Link className={`${buttonClass} inline-block`} href={`/membership/checkout/${attempt.id}`}>Continue to checkout</Link>
          )}
        </>
      )}
      {attempt?.status === "expired" && (
        <Notice message="Time expired before this attempt was submitted. No exam discount was earned." />
      )}
      {active && question && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-100 px-4 py-3 text-sm text-slate-800">
            <span>{active.answers.length} of {active.questions.length} answered</span>
            <span role="timer" className="font-semibold tabular-nums">
              Time left {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, "0")}
            </span>
          </div>
          <div className="grid gap-6 lg:grid-cols-[1fr_17rem]">
            <div className="space-y-5">
              <fieldset className="space-y-3" disabled={Boolean(pending) || deadlineReached || confirm}>
                <legend className="mb-3 text-lg font-semibold">
                  <span className="mb-1 block text-sm font-medium text-slate-600">Question {position + 1} of {active.questions.length}</span>
                  {question.prompt}
                </legend>
                {question.options.map((option) => (
                  <label key={option.id} className={`flex min-h-11 items-start gap-3 rounded-lg border px-3 py-3 ${selected === option.id ? "border-brand-600 bg-brand-50" : "border-slate-200"}`}>
                    <input type="radio" className="mt-0.5 size-4 shrink-0 accent-brand-700" name={question.id}
                      checked={selected === option.id} onChange={() => void answer(question.id, option.id)} />
                    <span>{option.text}</span>
                  </label>
                ))}
                {selected && <button type="button" className={`${linkClass} text-sm`} onClick={() => void answer(question.id)}>Clear answer</button>}
              </fieldset>
              <div className="flex items-center justify-between gap-4">
                <button type="button" className={`${linkClass} disabled:invisible`} disabled={position === 0 || confirm} onClick={() => setPosition(position - 1)}>Previous</button>
                {pending === "saving" && <span role="status" className="text-sm text-slate-600">Saving answer…</span>}
                <button type="button" className={`${linkClass} disabled:invisible`} disabled={position === active.questions.length - 1 || confirm}
                  onClick={() => setPosition(position + 1)}>Next</button>
              </div>
            </div>
            <nav aria-label="Exam questions" className="grid grid-cols-7 content-start gap-1.5 lg:grid-cols-5">
              {active.questions.map(({ id }, index) => {
                const answered = active.answers.some(({ questionId }) => questionId === id);
                return (
                  <button type="button" key={id} disabled={confirm}
                    aria-label={`Question ${index + 1}, ${answered ? "answered" : "unanswered"}`}
                    aria-current={index === position ? "step" : undefined}
                    className={`min-h-9 rounded-md border text-sm tabular-nums ${index === position ? "border-brand-700 bg-brand-700 text-white"
                      : answered ? "border-brand-200 bg-brand-100 text-brand-900" : "border-slate-200 bg-white text-slate-700"}`}
                    onClick={() => setPosition(index)}>{index + 1}</button>
                );
              })}
            </nav>
          </div>
          <div className="space-y-3 border-t border-slate-200 pt-4">
            {deadlineReached ? (
              <button type="button" className={linkClass}
                onClick={() => void fetchAttempt().then(receive).catch(handleError)}>Check attempt status</button>
            ) : confirm ? (
              <>
                <p className="text-sm text-slate-700">
                  {active.questions.length - active.answers.length} unanswered. Your answers will be final once submitted.
                </p>
                <div className="flex flex-wrap items-center gap-4">
                  <button type="button" className={buttonClass} disabled={Boolean(pending)} onClick={() => void submit()}>
                    {pending === "submitting" ? "Submitting…" : "Confirm submission"}
                  </button>
                  <button type="button" className={linkClass} disabled={Boolean(pending)} onClick={() => setConfirm(false)}>Keep reviewing</button>
                </div>
              </>
            ) : (
              <button type="button" className={buttonClass} disabled={Boolean(pending)} onClick={() => setConfirm(true)}>Review submission</button>
            )}
          </div>
        </>
      )}
    </AccountShell>
  );
}
