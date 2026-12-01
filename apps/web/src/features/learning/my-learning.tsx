"use client";

import { languageCourseOptions, languageLessonLabels, type CourseLesson, type Enrollment } from "@tig/contracts";
import Link from "@/components/site-link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { buttonClass, linkClass, Notice } from "@/components/account-ui";
import { DashboardShell, dashboardPanel } from "@/components/dashboard-ui";
import { WorkspaceState } from "@/components/workspace-state";
import { accountGet, accountMutation, ApiRequestError, errorMessage } from "@/lib/auth-api";
import { coursePrice, LearningNav } from "./catalog";
import { CoursePaymentLink } from "./course-payment-link";
import { CourseListingSkeleton } from "./course-listing-skeleton";
import { CertificateActions } from "./certificate-actions";
import { ProgramProgressPanel } from "./program-progress";
import { SpokenPractice } from "./spoken-practice";

function SpeakingProgress({ enrollment }: { enrollment: Enrollment }) {
  const progress = enrollment.languageProgress;
  return progress ? <p>{progress.completedSpeakingExercises} of {progress.speakingExercises} spoken exercises completed</p> : null;
}

function MockTestProgress({ enrollment }: { enrollment: Enrollment }) {
  const progress = enrollment.coachingProgress;
  return progress ? <p>{progress.attemptedMockTests} of {progress.mockTests} mock tests attempted · {progress.passedMockTests} passed</p> : null;
}

const enrollmentLabels = {
  requested: "Enrollment requested", active: "In progress", completed: "Completed", cancelled: "Cancelled", refunded: "Refunded",
} satisfies Record<Enrollment["status"], string>;

export function MyLearning() {
  const [enrollments, setEnrollments] = useState<Enrollment[]>();
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [signIn, setSignIn] = useState(false);
  const [cancelling, setCancelling] = useState<string>();

  useEffect(() => {
    let current = true;
    accountGet<Enrollment[]>("/me/learning").then((data) => { if (current) setEnrollments(data); })
      .catch((cause: unknown) => {
        if (!current) return;
        setSignIn(cause instanceof ApiRequestError && cause.status === 401);
        setLoadError(errorMessage(cause));
      });
    return () => { current = false; };
  }, [attempt]);

  async function cancel(id: string) {
    setCancelling(id);
    setError("");
    try {
      const updated = await accountMutation<Enrollment>(`/enrollments/${id}/cancel`, {});
      setEnrollments((current) => current?.map((item) => item.id === id ? updated : item));
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setCancelling(undefined);
    }
  }

  return (
    <DashboardShell title="My learning" navigation={<LearningNav />}>
      {error && <Notice message={error} error />}
      {loadError && (
        <WorkspaceState
          title="Enrollments couldn’t load"
          description={loadError}
          onRetry={() => { setLoadError(""); setSignIn(false); setAttempt((value) => value + 1); }}
          action={signIn && <Link className={linkClass} href="/login">Sign in</Link>}
        />
      )}
      {!enrollments && !loadError && <CourseListingSkeleton enrolled />}
      {enrollments?.length === 0 && (
        <WorkspaceState
          title="You have no enrollments yet"
          description="Find a course in the catalog to start learning."
          action={<Link className={buttonClass} href="/learning">Browse courses</Link>}
        />
      )}
      {!!enrollments?.length && (
        <ul className="grid gap-4 sm:grid-cols-2">
          {enrollments.map((enrollment) => (
            <li className={`${dashboardPanel} space-y-3`} key={enrollment.id}>
              <h2 className="break-words text-xl font-semibold">{enrollment.course.title}</h2>
              <p className="text-sm text-slate-700">
                {enrollmentLabels[enrollment.status]} · {coursePrice(enrollment.pricePaise)}
                {enrollment.paymentMode === "test" && " · Test mode"}
              </p>
              {enrollment.canOpenLessons && enrollment.course.talentHunt ? (
                <Link className={linkClass} href={`/learning/my/${enrollment.id}/assessments`}>Exam, results and rankings</Link>
              ) : enrollment.canOpenLessons && <>
                <p>{enrollment.completedLessons} of {enrollment.course.lessonCount} lessons completed</p>
                <SpeakingProgress enrollment={enrollment} />
                <MockTestProgress enrollment={enrollment} />
                {!!enrollment.requiredAssessments && enrollment.status !== "completed" &&
                  <p>{enrollment.passedRequiredAssessments} of {enrollment.requiredAssessments} required assessments passed</p>}
                <div className="flex flex-wrap gap-4">
                  <Link className={linkClass} href={`/learning/my/${enrollment.id}`}>Open lessons</Link>
                  <Link className={linkClass} href={`/learning/my/${enrollment.id}/assessments`}>
                    {enrollment.course.coachingCategory ? "Mock tests" : "Assessments"}
                  </Link>
                </div>
              </>}
              {enrollment.certificateCode && <CertificateActions enrollmentId={enrollment.id} code={enrollment.certificateCode} />}
              <CoursePaymentLink enrollment={enrollment} />
              {enrollment.status === "requested" && !enrollment.paymentOrderId && (
                <button className={linkClass} type="button" disabled={!!cancelling} onClick={() => void cancel(enrollment.id)}>
                  {cancelling === enrollment.id ? "Cancelling…" : "Cancel request"}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </DashboardShell>
  );
}

export function CourseRoom({ id }: { id: string }) {
  const router = useRouter();
  const [enrollment, setEnrollment] = useState<Enrollment>();
  const [lessons, setLessons] = useState<CourseLesson[]>();
  const [selectedId, setSelectedId] = useState<string>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const selected = lessons?.find((lesson) => lesson.id === selectedId);
  const subjects = new Map<string, CourseLesson[]>();
  for (const lesson of lessons ?? []) {
    const group = lesson.language ? languageLessonLabels[lesson.language.skill] : lesson.subject ?? "";
    const existing = subjects.get(group);
    if (existing) existing.push(lesson);
    else subjects.set(group, [lesson]);
  }

  useEffect(() => {
    let current = true;
    async function load() {
      const data = await accountGet<Enrollment>(`/me/learning/${id}`);
      if (!current) return;
      setEnrollment(data);
      if (!data.canOpenLessons) return;
      if (data.course.talentHunt) {
        router.replace(`/learning/my/${id}/assessments`);
        return;
      }
      const content = await accountGet<CourseLesson[]>(`/courses/${data.course.id}/lessons`);
      if (!current) return;
      setLessons(content);
      setSelectedId((content.find((lesson) => !lesson.completed) ?? content[0])?.id);
    }
    void load().catch((cause: unknown) => { if (current) setError(errorMessage(cause)); });
    return () => { current = false; };
  }, [id, router]);

  async function complete(lessonId: string) {
    setBusy(true);
    setError("");
    try {
      const data = await accountMutation<Enrollment>(`/enrollments/${id}/progress/${lessonId}`, {}, "PUT");
      setEnrollment(data);
      setLessons((current) => current?.map((lesson) => lesson.id === lessonId ? { ...lesson, completed: true } : lesson));
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function completeSpeaking(lessonId: string) {
    setBusy(true);
    setError("");
    try {
      const data = await accountMutation<Enrollment>(`/enrollments/${id}/speaking/${lessonId}`, {}, "PUT");
      setEnrollment(data);
      setLessons((current) => current?.map((lesson) => lesson.id === lessonId ? { ...lesson, speakingCompleted: true } : lesson));
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  const hasAccess = enrollment?.canOpenLessons;
  return (
    <DashboardShell title={enrollment?.course.title ?? "Course lessons"} navigation={<LearningNav />}>
      {error && <Notice message={error} error />}
      {!error && (!enrollment || (hasAccess && !lessons)) && <p role="status">Loading lessons…</p>}
      {enrollment && !hasAccess && (
        <Notice message={enrollment.status === "active" || enrollment.status === "completed"
          ? "This enrollment belongs to another payment environment." : enrollmentLabels[enrollment.status]} />
      )}
      {enrollment && lessons && (
        <>
          <p role="status">
            {enrollment.completedLessons} of {enrollment.course.lessonCount} lessons completed
            {enrollment.status === "completed" && " · Course complete"}
          </p>
          <SpeakingProgress enrollment={enrollment} />
          <MockTestProgress enrollment={enrollment} />
          {!!enrollment.requiredAssessments && enrollment.status !== "completed" &&
            <p>{enrollment.passedRequiredAssessments} of {enrollment.requiredAssessments} required assessments passed</p>}
          <Link className={linkClass} href={`/learning/my/${enrollment.id}/assessments`}>
            {enrollment.course.coachingCategory ? "Mock tests" : "Assessments"}
          </Link>
          {enrollment.certificateCode && <CertificateActions enrollmentId={id} code={enrollment.certificateCode} />}
          {enrollment.course.program && <ProgramProgressPanel enrollmentId={id} />}
          <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
            <nav className={dashboardPanel} aria-label="Course lessons">
              {[...subjects.entries()].map(([subject, lectures]) => (
                <div className="space-y-2 pb-4 last:pb-0" key={subject}>
                  {subject && <h2 className="break-words font-semibold">{subject}</h2>}
                  <ol className="space-y-3">
                    {lectures.map((lesson) => (
                      <li key={lesson.id}>
                        <button aria-current={lesson.id === selectedId ? "step" : undefined} className={`${linkClass} break-words text-left`}
                          type="button" onClick={() => setSelectedId(lesson.id)}>
                          {lesson.title}{lesson.completed && " · Complete"}
                        </button>
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
            </nav>
            {selected && (
              <article className={`${dashboardPanel} space-y-4`}>
                <h2 className="break-words text-2xl font-semibold">{selected.title}</h2>
                <p className="whitespace-pre-wrap break-words leading-relaxed">{selected.content}</p>
                {enrollment.course.languageOption && selected.language?.skill === "speaking" && (
                  <SpokenPractice key={selected.id} exercise={selected.language} saved={!!selected.speakingCompleted}
                    saving={busy} locale={languageCourseOptions[enrollment.course.languageOption].locale}
                    onComplete={() => void completeSpeaking(selected.id)} />
                )}
                {!selected.completed && (
                  <button className={buttonClass} type="button" disabled={busy || (selected.language?.skill === "speaking" && !selected.speakingCompleted)}
                    onClick={() => void complete(selected.id)}>Mark as complete</button>
                )}
              </article>
            )}
          </div>
        </>
      )}
    </DashboardShell>
  );
}
