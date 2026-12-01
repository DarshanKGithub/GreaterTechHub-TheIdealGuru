"use client";

import { academicProgramFeePaise, certifiedCourseFeePaise, coachingCategoryLabels, isAcademicProgram, isLanguageModule, languageCourseOptions, learningModuleLabels,
  minimumCoursePaymentPaise, talentHuntTiers,
  type AdminCourse, type CoachingCategory, type CourseDraft, type LanguageCourseOption, type LearningModule, type TalentHuntTier } from "@tig/contracts";
import Link from "@/components/site-link";
import { useEffect, useState, type FormEvent } from "react";
import { buttonClass, fieldClass, linkClass, Notice } from "@/components/account-ui";
import { DashboardShell, dashboardPanel } from "@/components/dashboard-ui";
import { WorkspaceState } from "@/components/workspace-state";
import { CourseManagerSkeleton } from "./course-listing-skeleton";
import { accountGet, accountMutation, errorMessage } from "@/lib/auth-api";
import { coursePrice } from "./catalog";
import { AcademicProgramFields, programFromForm } from "./academic-program-fields";
import { LanguageLessonFields, LanguageOptionField, languageLessonFromForm } from "./language-course-fields";

const defaultSkills = ["grammar", "vocabulary", "speaking"] as const;

export function AdminCourses() {
  const [courses, setCourses] = useState<AdminCourse[]>();
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [lessonIds, setLessonIds] = useState([0]);
  const [nextLessonId, setNextLessonId] = useState(1);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ message: string; error?: boolean }>();
  const [module, setModule] = useState("");
  const [tier, setTier] = useState<TalentHuntTier>("school");
  const isHunt = module === "talent-hunt";
  const isProgram = isAcademicProgram(module);
  const isLanguage = isLanguageModule(module);
  const isCoaching = module === "competitive-coaching";
  const isCertified = module === "certified-courses";
  const locationLabel = talentHuntTiers[tier].locationLabel;

  useEffect(() => {
    let current = true;
    accountGet<AdminCourse[]>("/admin/courses").then((data) => { if (current) setCourses(data); })
      .catch((cause: unknown) => { if (current) setLoadError(errorMessage(cause)); });
    return () => { current = false; };
  }, [attempt]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const value = (key: string) => String(fields.get(key) ?? "");
    const price = value("price");
    const pricePaise = price === "" ? null : Math.round(Number(price) * 100);
    if (pricePaise && pricePaise < minimumCoursePaymentPaise) {
      setNotice({ message: "Enter at least ₹1 for a paid course.", error: true });
      return;
    }
    const draft: CourseDraft = {
      module: value("module") as LearningModule,
      title: value("title"),
      description: value("description"),
      pricePaise: isCertified ? certifiedCourseFeePaise : isHunt ? talentHuntTiers[tier].pricePaise : isProgram ? academicProgramFeePaise : pricePaise,
      lessons: isHunt || isProgram ? [] : lessonIds.map((id) => ({
        title: value(`title-${id}`), content: value(`content-${id}`),
        language: isLanguage ? languageLessonFromForm(fields, id) : undefined,
      })),
      languageOption: isLanguage ? value("language-option") as LanguageCourseOption : undefined,
      coachingCategory: isCoaching ? value("coaching-category") as CoachingCategory : undefined,
      program: isProgram ? programFromForm(fields) : undefined,
      talentHunt: isHunt ? {
        tier, location: locationLabel ? value("location") : null,
        opensAt: new Date(value("opensAt")).toISOString(), closesAt: new Date(value("closesAt")).toISOString(),
      } : undefined,
    };
    setBusy(true);
    setNotice(undefined);
    try {
      const course = await accountMutation<AdminCourse>("/admin/courses", draft);
      setCourses((current) => [course, ...(current ?? [])]);
      form.reset();
      setModule("");
      setTier("school");
      setLessonIds([0]);
      setNextLessonId(1);
      setNotice({ message: "Course draft created." });
    } catch (cause) {
      setNotice({ message: errorMessage(cause), error: true });
    } finally {
      setBusy(false);
    }
  }

  async function changePublication(id: string, status: "published" | "archived") {
    setBusy(true);
    setNotice(undefined);
    try {
      const course = await accountMutation<AdminCourse>(`/admin/courses/${id}`, { status }, "PATCH");
      setCourses((current) => current?.map((item) => item.id === id ? course : item));
      setNotice({ message: status === "published" ? "Course published." : "Course archived." });
    } catch (cause) {
      setNotice({ message: errorMessage(cause), error: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <DashboardShell title="Manage courses" navigation={
      <>
        <Link className={linkClass} href="/admin">Admin dashboard</Link>
        <Link className={linkClass} href="/learning">Course catalog</Link>
      </>
    }>
      {notice && <Notice {...notice} />}
      {loadError && (
        <WorkspaceState title="Courses couldn’t load" description={loadError} onRetry={() => {
          setLoadError("");
          setAttempt((value) => value + 1);
        }} />
      )}
      {!courses && !loadError && <CourseManagerSkeleton />}
      {courses && (
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <section className={dashboardPanel} aria-labelledby="course-draft">
            <h2 id="course-draft" className="text-xl font-semibold">Create a course draft</h2>
            <form className="mt-4 space-y-4" onSubmit={create}>
              <label className="block text-sm font-medium">Subject area
                <select className={fieldClass} name="module" value={module} onChange={(event) => {
                  const next = event.target.value;
                  if (isLanguageModule(next) && !isLanguage && lessonIds.length < 3) {
                    const added = Array.from({ length: 3 - lessonIds.length }, (_, index) => nextLessonId + index);
                    setLessonIds([...lessonIds, ...added]);
                    setNextLessonId(nextLessonId + added.length);
                  }
                  setModule(next);
                }} required>
                  <option value="">Choose a subject area</option>
                  {Object.entries(learningModuleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <label className="block text-sm font-medium">Course title
                <input className={fieldClass} name="title" maxLength={140} required />
              </label>
              <label className="block text-sm font-medium">Description
                <textarea className={fieldClass} name="description" maxLength={3000} rows={3} required />
              </label>
              {isCoaching && (
                <label className="block text-sm font-medium">Exam category
                  <select className={fieldClass} name="coaching-category" required>
                    <option value="">Choose an exam</option>
                    {Object.entries(coachingCategoryLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
              )}
              {isHunt ? (
                <fieldset className="space-y-3 rounded-lg border border-slate-200 p-3">
                  <legend className="px-1 font-medium">Talent Hunt eligibility and schedule</legend>
                  <label className="block text-sm font-medium">Level
                    <select className={fieldClass} value={tier} onChange={(event) => setTier(event.target.value as TalentHuntTier)}>
                      {Object.entries(talentHuntTiers).map(([value, details]) => (
                        <option key={value} value={value}>{details.label} · {coursePrice(details.pricePaise)}</option>
                      ))}
                    </select>
                  </label>
                  {locationLabel && <label className="block text-sm font-medium">Eligible {locationLabel.toLowerCase()}
                    <input className={fieldClass} maxLength={100} name="location" required />
                  </label>}
                  <p className="text-sm text-slate-600">Entries are ranked separately for classes 8–12, undergraduate years 1–4, and postgraduate years 1–2.</p>
                  <p className="text-sm text-slate-600">Prizes per category, from first to third: {talentHuntTiers[tier].prizesPaise.map(coursePrice).join(", ")}.</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block text-sm font-medium">Exam opens
                      <input className={fieldClass} name="opensAt" type="datetime-local" required />
                    </label>
                    <label className="block text-sm font-medium">Exam closes
                      <input className={fieldClass} name="closesAt" type="datetime-local" required />
                    </label>
                  </div>
                  <p className="text-sm text-slate-600">Times use this device’s time zone. Publish one timed assessment before publishing the competition.</p>
                </fieldset>
              ) : isProgram ? <AcademicProgramFields module={module} courses={courses} /> : <>
              {isLanguage ? <LanguageOptionField module={module} /> : isCertified ? (
                <div className="space-y-1 text-sm">
                  <p className="font-medium">{coursePrice(certifiedCourseFeePaise)} per certified course</p>
                  <p className="text-slate-600">Add the lessons, then publish a required assessment before publishing the course.</p>
                </div>
              ) : <>
              <label className="block text-sm font-medium">Price in rupees
                <input aria-describedby="price-guidance" className={fieldClass} name="price" type="number" min={0} max={1000000} step="0.01" />
              </label>
              <p id="price-guidance" className="text-sm text-slate-600">Enter at least ₹1 for a paid course, 0 for free enrollment, or leave it blank if pricing is pending.</p>
              </>}
              {lessonIds.map((id, index) => (
                <fieldset className="space-y-3 rounded-lg border border-slate-200 p-3" key={id}>
                  <legend className="px-1 font-medium">Lesson {index + 1}</legend>
                  <label className="block text-sm font-medium">Lesson title
                    <input className={fieldClass} name={`title-${id}`} maxLength={140} required />
                  </label>
                  <label className="block text-sm font-medium">Lesson content
                    <textarea className={fieldClass} name={`content-${id}`} maxLength={6000} rows={5} required />
                  </label>
                  {isLanguage && <LanguageLessonFields id={id} initialSkill={defaultSkills[index % defaultSkills.length]} />}
                  {lessonIds.length > 1 && (
                    <button type="button" className={linkClass} onClick={() => setLessonIds(lessonIds.filter((lessonId) => lessonId !== id))}>
                      Remove lesson {index + 1}
                    </button>
                  )}
                </fieldset>
              ))}
              </>}
              <div className="flex flex-wrap items-center gap-4">
                {!isHunt && !isProgram && <button type="button" className={linkClass} disabled={busy || lessonIds.length >= 60} onClick={() => {
                  setLessonIds([...lessonIds, nextLessonId]);
                  setNextLessonId(nextLessonId + 1);
                }}>Add lesson</button>}
                <button className={buttonClass} disabled={busy}>Save draft</button>
              </div>
            </form>
          </section>
          <section aria-labelledby="admin-course-list" className="space-y-3">
            <h2 className="text-xl font-semibold" id="admin-course-list">Courses</h2>
            {courses.length === 0 && <WorkspaceState title="No courses have been created yet" description="Use the draft form to create your first course." compact />}
            {!!courses.length && (
              <ul className="space-y-3">
                {courses.map((course) => (
                  <li className={`${dashboardPanel} space-y-2`} key={course.id}>
                    <h3 className="break-words text-lg font-semibold">{course.title}</h3>
                    <p className="text-sm text-slate-700">
                      {course.languageOption ? languageCourseOptions[course.languageOption].label : learningModuleLabels[course.module]} · {coursePrice(course.pricePaise)}
                      {course.talentHunt ? ` · ${talentHuntTiers[course.talentHunt.tier].label}` : ` · ${course.lessonCount} lessons`}
                      {course.coachingCategory && ` · ${coachingCategoryLabels[course.coachingCategory]}`}
                    </p>
                    <p className="text-sm capitalize">{course.status}</p>
                    <div className="flex flex-wrap gap-4">
                      <Link className={linkClass} href={`/admin/courses/${course.id}/assessments`}
                        aria-label={`Manage assessments for ${course.title}`}>Assessments</Link>
                      {course.program && <Link className={linkClass} href={`/admin/courses/${course.id}/internships`}>Internships</Link>}
                      {course.status !== "published" && (
                        <button aria-label={`Publish ${course.title}`} className={linkClass} type="button" disabled={busy}
                          onClick={() => void changePublication(course.id, "published")}>Publish</button>
                      )}
                      {course.status !== "archived" && (
                        <button aria-label={`Archive ${course.title}`} className={linkClass} type="button" disabled={busy}
                          onClick={() => void changePublication(course.id, "archived")}>Archive</button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </DashboardShell>
  );
}
