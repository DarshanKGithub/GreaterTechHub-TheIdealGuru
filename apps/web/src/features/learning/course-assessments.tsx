"use client";

import { assessmentKindLabels, coachingCategoryLabels, type AssessmentAttempt, type CourseAssessments } from "@tig/contracts";
import Link from "@/components/site-link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { buttonClass, linkClass, Notice } from "@/components/account-ui";
import { DashboardShell, dashboardPanel } from "@/components/dashboard-ui";
import { accountGet, accountMutation, errorMessage } from "@/lib/auth-api";
import { LearningNav } from "./catalog";
import { contestTime, ProgramCalendar } from "./program-calendar";
import { TalentLeaderboard } from "./talent-rankings";

export function CourseAssessmentList({ enrollmentId }: { enrollmentId: string }) {
  const router = useRouter();
  const [list, setList] = useState<CourseAssessments>();
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState("");
  const path = `/enrollments/${enrollmentId}/assessments`;
  const href = `/learning/my/${enrollmentId}/assessments`;

  useEffect(() => {
    let current = true;
    accountGet<CourseAssessments>(path).then((data) => { if (current) setList(data); })
      .catch((cause: unknown) => { if (current) setError(errorMessage(cause)); });
    return () => { current = false; };
  }, [path]);

  async function start(id: string) {
    setBusy(id);
    setError("");
    try {
      const attempt = await accountMutation<AssessmentAttempt>(`${path}/${id}/attempts`, {});
      router.push(`${href}/${attempt.id}`);
    } catch (cause) {
      setError(errorMessage(cause));
      setBusy(undefined);
    }
  }

  return (
    <DashboardShell title={list?.talentHunt ? "Talent Hunt exam" : list?.program ? "Scheduled program exam"
      : list?.coachingCategory ? `${coachingCategoryLabels[list.coachingCategory]} mock tests` : "Course assessments"} navigation={<LearningNav />}>
      {list && !list.talentHunt && <Link className={linkClass} href={`/learning/my/${enrollmentId}`}>Back to lessons</Link>}
      {error && <Notice error message={error} />}
      {!list && !error && <p role="status">Loading assessments…</p>}
      {list && (
        <>
          {list.talentHunt && (
            <p>Exam window {contestTime(list.talentHunt.opensAt)} to {contestTime(list.talentHunt.closesAt)}.
              Your attempt ends when its timer runs out or the exam window closes.
            </p>
          )}
          {list.program && <ProgramCalendar program={list.program} />}
          {list.available.length === 0 && <p className={dashboardPanel}>There are no published assessments for this course.</p>}
          {!!list.available.length && (
            <ul className="grid gap-4 sm:grid-cols-2">
              {list.available.map((item) => {
                const open = list.attempts.find((attempt) => attempt.assessmentId === item.id && attempt.status === "started");
                return (
                  <li className={`${dashboardPanel} space-y-3`} key={item.id}>
                    <p className="text-sm text-slate-600">
                      {list.talentHunt ? "Ranked exam" : list.program ? "Required exam" : `${assessmentKindLabels[item.kind]} · ${item.required ? "Required" : "Optional"}`}
                    </p>
                    <h2 className="break-words text-xl font-semibold">{item.title}</h2>
                    <p>{item.questionCount} questions · {item.durationMinutes ? `${item.durationMinutes} minutes` : "Untimed"} · {item.passPercent}% to pass</p>
                    <p className="text-sm">{item.attemptsUsed} of {item.maxAttempts} attempts used in version {item.version}{item.passed && " · Passed"}</p>
                    {open ? (
                      <Link className={linkClass} href={`${href}/${open.id}`}>Resume attempt</Link>
                    ) : item.attemptsUsed < item.maxAttempts && (!list.talentHunt || list.talentHunt.canStart)
                      && (!list.program || list.program.canStart) && (
                      <button className={buttonClass} type="button" disabled={!!busy} onClick={() => void start(item.id)}>
                        {busy === item.id ? "Opening…" : list.talentHunt ? "Start Talent Hunt exam"
                          : list.coachingCategory && item.kind === "mock_test" ? "Start mock test" : "Start assessment"}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {!!list.attempts.length && (
            <section className={dashboardPanel} aria-labelledby="attempt-history">
              <h2 id="attempt-history" className="text-xl font-semibold">Attempt history</h2>
              <ul className="mt-4 space-y-3">
                {list.attempts.map((attempt) => (
                  <li className="space-y-1 border-t border-slate-200 pt-3" key={attempt.id}>
                    <Link className={`${linkClass} break-words`} href={`${href}/${attempt.id}`}>
                      {attempt.title} · Version {attempt.version} · Attempt {attempt.number}
                    </Link>
                    <p className="text-sm">
                      {attempt.result ? `${attempt.result.scorePercent}% · ${attempt.result.passed ? "Passed" : "Did not pass"}`
                        : attempt.status === "started" ? "In progress" : attempt.status === "graded" ? "Awaiting result release" : "Expired"}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {list.talentHunt && <TalentLeaderboard enrollmentId={enrollmentId} />}
        </>
      )}
    </DashboardShell>
  );
}
