"use client";

import type { AssessmentAttempt } from "@tig/contracts";
import Link from "@/components/site-link";
import { useCallback, useEffect, useState } from "react";
import { buttonClass, linkClass, Notice } from "@/components/account-ui";
import { DashboardShell, dashboardPanel } from "@/components/dashboard-ui";
import { accountGet, accountMutation, ApiRequestError, errorMessage } from "@/lib/auth-api";
import { LearningNav } from "./catalog";
import { contestTime } from "./program-calendar";

export function CourseAssessmentAttempt({ enrollmentId, attemptId }: { enrollmentId: string; attemptId: string }) {
  const path = `/enrollments/${enrollmentId}/assessment-attempts/${attemptId}`;
  const [attempt, setAttempt] = useState<AssessmentAttempt>();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [deadline, setDeadline] = useState<number>();
  const [seconds, setSeconds] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [review, setReview] = useState(false);
  const [notice, setNotice] = useState<{ message: string; error?: boolean }>();

  const apply = useCallback((data: AssessmentAttempt) => {
    setAttempt(data);
    setAnswers(Object.fromEntries((data.answers ?? []).map(({ questionId, optionId }) => [questionId, optionId])));
    const ms = data.expiresAt && data.status === "started" ? Date.parse(data.expiresAt) - Date.parse(data.serverTime) : undefined;
    setDeadline(ms === undefined ? undefined : performance.now() + ms);
    setSeconds(ms === undefined ? undefined : Math.max(0, Math.ceil(ms / 1000)));
  }, []);

  useEffect(() => {
    let current = true;
    accountGet<AssessmentAttempt>(path).then((data) => { if (current) apply(data); })
      .catch((cause: unknown) => { if (current) setNotice({ message: errorMessage(cause), error: true }); });
    return () => { current = false; };
  }, [path, apply]);

  useEffect(() => {
    if (deadline === undefined) return;
    const timer = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((deadline - performance.now()) / 1000));
      setSeconds(remaining);
      if (remaining === 0) window.clearInterval(timer);
    }, 250);
    return () => window.clearInterval(timer);
  }, [deadline]);

  async function send(action: "answers" | "submit") {
    if (attempt?.revision === undefined) return;
    setBusy(true);
    setNotice(undefined);
    try {
      const data = await accountMutation<AssessmentAttempt>(`${path}/${action}`, {
        revision: attempt.revision,
        answers: Object.entries(answers).map(([questionId, optionId]) => ({ questionId, optionId })),
      });
      apply(data);
      setReview(false);
      if (action === "answers") setNotice({ message: "Answers saved." });
    } catch (cause) {
      if (cause instanceof ApiRequestError && cause.code === "ASSESSMENT_EXPIRED") {
        setSeconds(0);
        setDeadline(undefined);
      }
      setNotice({ message: errorMessage(cause), error: true });
    } finally {
      setBusy(false);
    }
  }

  const expired = attempt?.status === "expired" || (attempt?.status === "started" && seconds === 0);
  return (
    <DashboardShell title={attempt?.title ?? "Assessment attempt"} navigation={<LearningNav />}>
      <Link className={linkClass} href={`/learning/my/${enrollmentId}/assessments`}>Back to assessments</Link>
      {notice && <Notice {...notice} />}
      {!attempt && !notice && <p role="status">Loading assessment…</p>}
      {expired && <Notice message="Time expired before submission. This attempt has no score." />}
      {attempt?.status === "graded" && !attempt.result && attempt.resultsAt &&
        <Notice message={`Exam submitted. Results will be released on ${contestTime(attempt.resultsAt)}.`} />}
      {attempt?.result && (
        <section className={`${dashboardPanel} space-y-3`} aria-labelledby="assessment-result">
          <h2 id="assessment-result" className="text-xl font-semibold">Assessment result</h2>
          <p className="text-2xl font-semibold">{attempt.result.scorePercent}% · {attempt.result.passed ? "Passed" : "Did not pass"}</p>
          <p>{attempt.result.correctCount} of {attempt.result.questionCount} correct · {attempt.result.passPercent}% to pass</p>
          <Link className={linkClass} href={`/learning/my/${enrollmentId}`}>View course progress</Link>
        </section>
      )}
      {!expired && attempt?.questions && (
        <>
          {seconds !== undefined && (
            <p role="timer" className="font-semibold">Time remaining {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</p>
          )}
          {attempt.questions.map((question, index) => (
            <fieldset className={`${dashboardPanel} space-y-3`} key={question.id} disabled={busy || review}>
              <legend className="break-words px-1 font-semibold">{index + 1}. {question.prompt}</legend>
              {question.options.map((option) => (
                <label key={option.id} className="flex items-baseline gap-3 break-words">
                  <input type="radio" name={question.id} value={option.id} checked={answers[question.id] === option.id}
                    onChange={() => setAnswers((current) => ({ ...current, [question.id]: option.id }))} />
                  <span className="min-w-0">{option.text}</span>
                </label>
              ))}
            </fieldset>
          ))}
          <div className="space-y-3">
            {review && <p role="status">You answered {Object.keys(answers).length} of {attempt.questions.length} questions. Unanswered questions earn zero.</p>}
            <div className="flex flex-wrap gap-4">
              {review ? <>
                <button className={buttonClass} type="button" disabled={busy} onClick={() => void send("submit")}>Submit and grade</button>
                <button className={linkClass} type="button" disabled={busy} onClick={() => setReview(false)}>Continue editing</button>
              </> : <>
                <button className={buttonClass} type="button" disabled={busy} onClick={() => void send("answers")}>Save answers</button>
                <button className={buttonClass} type="button" disabled={busy} onClick={() => setReview(true)}>Review submission</button>
              </>}
            </div>
          </div>
        </>
      )}
    </DashboardShell>
  );
}
