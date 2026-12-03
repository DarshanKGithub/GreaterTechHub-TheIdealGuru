"use client";

import { coachingCategoryLabels, isLanguageModule, languageCourseOptions, learningModuleLabels, minimumCoursePaymentPaise, talentAcademicCategories, talentHuntTiers,
  type CourseSummary, type Enrollment, type LearningModule, type TalentAcademicCategory, type TalentEntry } from "@tig/contracts";
import Link from "@/components/site-link";
import { useEffect, useState } from "react";
import { buttonClass, fieldClass, linkClass, Notice } from "@/components/account-ui";
import { DashboardShell, dashboardPanel } from "@/components/dashboard-ui";
import { WorkspaceState } from "@/components/workspace-state";
import { rupees } from "@/features/membership/labels";
import { accountMutation, ApiRequestError, errorMessage, publicGet } from "@/lib/auth-api";
import { CoursePaymentLink } from "./course-payment-link";
import { CourseListingSkeleton } from "./course-listing-skeleton";
import { contestTime, ProgramCalendar } from "./program-calendar";

export const coursePrice = (pricePaise: number | null) =>
  pricePaise === null ? "Price to be confirmed" : pricePaise === 0 ? "Free" : rupees(pricePaise);

export function LearningNav() {
  return <>
    <Link className={linkClass} href="/learning">Course catalog</Link>
    <Link className={linkClass} href="/learning/my">My learning</Link>
    <Link className={linkClass} href="/dashboard">Dashboard</Link>
  </>;
}

export function CourseCatalog({ initialModule = "" }: { initialModule?: LearningModule | "" }) {
  const [courses, setCourses] = useState<CourseSummary[]>();
  const [module, setModule] = useState<string>(initialModule);
  const [option, setOption] = useState("");
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    publicGet<CourseSummary[]>("/learning/catalog")
      .then((data) => { if (current) setCourses(data); })
      .catch((cause: unknown) => { if (current) setError(errorMessage(cause)); });
    return () => { current = false; };
  }, [attempt]);

  const visible = courses?.filter((course) => (!module || course.module === module)
    && (!option || (course.languageOption ?? course.coachingCategory) === option));
  const filtered = Boolean(module || option);
  return (
    <DashboardShell title="Course catalog" navigation={<LearningNav />} intro={{ description: "Find published courses by subject area, language, or exam category.", photo: "libraryShelves" }}>
      <div className="flex flex-wrap gap-4">
        <label className="block max-w-xs text-sm font-medium">Subject area
          <select className={fieldClass} value={module} onChange={(event) => { setModule(event.target.value); setOption(""); }}>
            <option value="">All subject areas</option>
            {Object.entries(learningModuleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        {isLanguageModule(module) && <label className="block max-w-xs text-sm font-medium">Language course option
          <select className={fieldClass} value={option} onChange={(event) => setOption(event.target.value)}>
            <option value="">All language options</option>
            {Object.entries(languageCourseOptions).filter(([, config]) => config.module === module).map(([key, config]) =>
              <option key={key} value={key}>{config.label}</option>)}
          </select>
        </label>}
        {module === "competitive-coaching" && <label className="block max-w-xs text-sm font-medium">Exam category
          <select className={fieldClass} value={option} onChange={(event) => setOption(event.target.value)}>
            <option value="">All exam categories</option>
            {Object.entries(coachingCategoryLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>}
      </div>
      {error && (
        <WorkspaceState title="Courses couldn’t load" description={error} onRetry={() => {
          setError("");
          setAttempt((value) => value + 1);
        }} />
      )}
      {!courses && !error && <CourseListingSkeleton />}
      {visible?.length === 0 && (
        <WorkspaceState
          title={filtered ? "No courses match these filters" : "No courses published yet"}
          description={filtered ? "Try another subject area or clear your filters to see all courses." : "Courses will appear here as they’re published."}
          action={filtered && (
            <button className={buttonClass} type="button" onClick={() => { setModule(""); setOption(""); }}>Clear filters</button>
          )}
        />
      )}
      {!!visible?.length && (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((course) => (
            <li className={dashboardPanel} key={course.id}>
              <p className="text-sm text-slate-600">
                {course.languageOption ? languageCourseOptions[course.languageOption].label : learningModuleLabels[course.module]}
                {course.coachingCategory && ` · ${coachingCategoryLabels[course.coachingCategory]}`}
              </p>
              <h2 className="mt-2 break-words text-xl font-semibold">
                <Link className={linkClass} href={`/learning/${course.module}/${course.id}`}>{course.title}</Link>
              </h2>
              <p className="mt-2 line-clamp-3 break-words text-slate-700">{course.description}</p>
              <p className="mt-4 text-sm font-medium">{coursePrice(course.pricePaise)}
                {course.talentHunt ? ` · ${talentHuntTiers[course.talentHunt.tier].label} level` : ` · ${course.lessonCount} lessons`}
              </p>
            </li>
          ))}
        </ul>
      )}
    </DashboardShell>
  );
}

export function CourseDetails({ module, id }: { module: LearningModule; id: string }) {
  const [course, setCourse] = useState<CourseSummary>();
  const [enrollment, setEnrollment] = useState<Enrollment>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [signIn, setSignIn] = useState(false);
  const [alreadyEnrolled, setAlreadyEnrolled] = useState(false);

  useEffect(() => {
    let current = true;
    publicGet<CourseSummary>(`/${module}/${id}`)
      .then((data) => { if (current) setCourse(data); })
      .catch((cause: unknown) => { if (current) setError(errorMessage(cause)); });
    return () => { current = false; };
  }, [id, module]);

  async function enroll(entry?: TalentEntry) {
    setBusy(true);
    setError("");
    try {
      setEnrollment(await accountMutation<Enrollment>(`/${module}/requests`, { courseId: id, ...entry }));
    } catch (cause) {
      if (cause instanceof ApiRequestError && cause.status === 401) setSignIn(true);
      else if (cause instanceof ApiRequestError && cause.code === "ENROLLMENT_EXISTS") setAlreadyEnrolled(true);
      else setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  const hasPayablePrice = (course?.pricePaise ?? 0) >= minimumCoursePaymentPaise;
  const hunt = course?.talentHunt;
  const tier = hunt && talentHuntTiers[hunt.tier];
  const legacyGrades = hunt?.minimumGrade !== undefined;
  return (
    <DashboardShell title={course?.title ?? "Course details"} navigation={<LearningNav />}>
      {error && <Notice message={error} error />}
      {!course && !error && <p role="status">Loading course…</p>}
      {course && (
        <section className={`${dashboardPanel} space-y-4`}>
          <p className="text-sm text-slate-600">{course.languageOption ? languageCourseOptions[course.languageOption].label : learningModuleLabels[module]}
            {course.coachingCategory && ` · ${coachingCategoryLabels[course.coachingCategory]}`}
            {tier ? ` · ${tier.label} level` : ` · ${course.lessonCount} lessons`}
          </p>
          <p className="max-w-prose whitespace-pre-wrap break-words">{course.description}</p>
          <p className="font-semibold">{coursePrice(course.pricePaise)}</p>
          {module === "certified-courses" && <p>Complete every lesson and pass all required assessments to earn a verifiable certificate.</p>}
          {course.languageOption && <p>Grammar, vocabulary, spoken practice, and required quizzes or assessments.</p>}
          {course.coachingCategory && <p>Study the course lessons and practise with timed mock tests.</p>}
          {course.program && (
            <>
              <ProgramCalendar program={course.program} />
              <p>Subjects: {course.program.subjects.join(", ")}</p>
              {course.program.previousSessionTitle && <p>A passing result in {course.program.previousSessionTitle} is required to enroll.</p>}
            </>
          )}
          {hunt && (
            <dl className="space-y-2 text-sm">
              {legacyGrades ? (
                <div><dt className="font-semibold">Eligible grades</dt><dd>{hunt.minimumGrade} to {hunt.maximumGrade}</dd></div>
              ) : (
                <>
                  <div><dt className="font-semibold">Eligible academic categories</dt><dd>Classes 8–12, undergraduate years 1–4, and postgraduate years 1–2</dd></div>
                  {tier && <div><dt className="font-semibold">Prizes in each category</dt>
                    <dd>First {coursePrice(tier.prizesPaise[0])} · Second {coursePrice(tier.prizesPaise[1])} · Third {coursePrice(tier.prizesPaise[2])}</dd>
                  </div>}
                </>
              )}
              {hunt.location && <div><dt className="font-semibold">Eligible {tier && tier.locationLabel?.toLowerCase()}</dt><dd>{hunt.location}</dd></div>}
              <div><dt className="font-semibold">Registration closes and exam opens</dt><dd>{contestTime(hunt.opensAt)}</dd></div>
              <div><dt className="font-semibold">Exam closes</dt><dd>{contestTime(hunt.closesAt)}</dd></div>
            </dl>
          )}
          {signIn ? (
            <Link className={buttonClass} href="/login">Sign in to enroll</Link>
          ) : enrollment?.canOpenLessons ? (
            <Link className={buttonClass} href={`/learning/my/${enrollment.id}`}>Open lessons</Link>
          ) : alreadyEnrolled ? (
            <Link className={buttonClass} href="/learning/my">View your enrollment</Link>
          ) : enrollment ? (
            hasPayablePrice
              ? <CoursePaymentLink enrollment={enrollment} />
              : <Link className={buttonClass} href="/learning/my">View enrollment request</Link>
          ) : hunt ? (
            <form className="max-w-sm space-y-3" onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              const location = tier?.locationLabel ? String(form.get("location")) : undefined;
              const eligibility = legacyGrades
                ? { grade: Number(form.get("grade")) }
                : { category: String(form.get("category")) as TalentAcademicCategory };
              void enroll({ ...eligibility, location });
            }}>
              {legacyGrades ? (
                <label className="block text-sm font-medium">Your current grade
                  <input className={fieldClass} name="grade" type="number" min={1} max={12} required />
                </label>
              ) : (
                <label className="block text-sm font-medium">Your academic category
                  <select className={fieldClass} name="category" defaultValue="" required>
                    <option value="" disabled>Choose your class or year</option>
                    {Object.entries(talentAcademicCategories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
              )}
              {tier && tier.locationLabel && <label className="block text-sm font-medium">Your {tier.locationLabel.toLowerCase()}
                <input className={fieldClass} name="location" maxLength={100} required />
              </label>}
              <button className={buttonClass} disabled={busy}>Check eligibility and register</button>
            </form>
          ) : (
            <button className={buttonClass} type="button" disabled={busy} onClick={() => void enroll()}>
              {course.pricePaise === 0 ? "Enroll for free" : hasPayablePrice ? "Enroll in course" : "Request enrollment"}
            </button>
          )}
          {enrollment?.status === "requested" && !hasPayablePrice && <p role="status">Your request was saved. Pricing is awaiting confirmation.</p>}
        </section>
      )}
    </DashboardShell>
  );
}
