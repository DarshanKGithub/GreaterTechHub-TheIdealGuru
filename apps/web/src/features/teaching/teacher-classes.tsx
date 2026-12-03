"use client";

import { classAttendanceStatuses, type TeacherClass } from "@tig/contracts";
import Link from "@/components/site-link";
import { useState, type ReactNode } from "react";
import { buttonClass, fieldClass } from "@/components/account-ui";
import { WorkspaceState } from "@/components/workspace-state";
import { accountMutation } from "@/lib/auth-api";
import { AssessmentEditor, LessonEditor } from "./class-editors";
import { ClassFeedback, formText, useClassData } from "./class-ui";
import { TeacherLiveSessions } from "./live-sessions";
import { teacherSections as sections, type TeacherSection, type TeacherSectionId } from "./teacher-sections";
import styles from "./teacher-dashboard.module.css";

const base = "/teacher/classes";
const today = () => new Date().toISOString().slice(0, 10);

function SectionIcon({ section }: { section: TeacherSection }) {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={section.icon} /></svg>;
}

function TeachingSection({ section, children }: { section: TeacherSection; children: ReactNode }) {
  return (
    <section className={styles.panel} id={section.id} aria-labelledby={`${section.id}-heading`} tabIndex={-1}>
      <header className={styles.sectionHeading}>
        <span className={styles.icon}><SectionIcon section={section} /></span>
        <h2 id={`${section.id}-heading`}>{section.title}</h2>
      </header>
      {children}
    </section>
  );
}

export function TeacherClassPage({ id, section }: { id: string; section?: TeacherSectionId }) {
  return <ClassWorkspace key={`${id}/${section ?? "overview"}`} id={id} section={section} />;
}

function ClassWorkspace({ id, section }: { id: string; section?: TeacherSectionId }) {
  const classPath = `${base}/${encodeURIComponent(id)}`;
  const [day, setDay] = useState(today);
  const { data: selectedDay, lastData: data, loadError, notice, busy, run, retry } = useClassData<TeacherClass>(`${classPath}?day=${day}`);
  const updating = busy || !selectedDay;
  const counts = data && {
    students: `${data.students.length} assigned`,
    attendance: `${data.attendance.length} of ${data.students.length} recorded today`,
    lessons: `${data.lessons.length} posted`,
    assessments: `${data.assessments.length} created`,
    marks: `${data.assessments.reduce((count, assessment) => count + assessment.marks.length, 0)} recorded`,
  };

  return (
    <main className={styles.classWorkspace} id="main-content" tabIndex={-1}>
      <header className={styles.overview}>
          <h1>{data?.classroom.title ?? "Class workspace"}</h1>
          {data && <nav className={styles.sideNavigation} aria-label="Class tools">
            <ul>
              <li><Link href={classPath} aria-current={!section ? "page" : undefined}>Class overview</Link></li>
              {sections.map((item) => <li key={item.id}>
                <Link href={`${classPath}/${item.id}`} aria-current={section === item.id ? "page" : undefined}>{item.title}</Link>
              </li>)}
            </ul>
          </nav>}
          {!section && counts && (
            <dl className={styles.tools}>
              {sections.filter((item) => item.id !== "live-sessions").map((item) => (
                <div key={item.id} className={styles.tool}>
                  <dt>{item.title}</dt>
                  <dd className={styles.muted}>{counts[item.id]}</dd>
                </div>
              ))}
            </dl>
          )}
      </header>
      <div className={styles.feedback}>
        {loadError ? <WorkspaceState title="Class couldn’t load" description={loadError} onRetry={retry} />
          : <ClassFeedback loading={!data} notice={notice} />}
      </div>
      {data && section && (
        <>
          {section === "live-sessions" && <TeachingSection section={sections[5]}>
            <TeacherLiveSessions classPath={classPath} />
          </TeachingSection>}
          {section === "students" && (
            <TeachingSection section={sections[0]}>
              {data.students.length === 0 ? <p className={styles.muted}>No students have been assigned to this class.</p> : (
                <ul className={styles.roster}>
                  {data.students.map(({ id: studentId, name }) => (
                    <li key={studentId}><span aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span><span>{name}</span></li>
                  ))}
                </ul>
              )}
            </TeachingSection>
          )}
          {section === "attendance" && (
            <TeachingSection section={sections[1]}>
              <div className={styles.attendanceHeader}>
                <label className={styles.date}>Attendance date
                  <input className={fieldClass} type="date" value={day} max={today()} disabled={busy}
                    onChange={(event) => { if (event.target.value) setDay(event.target.value); }} />
                </label>
                <p className={styles.muted} role="status">
                  {selectedDay ? `${selectedDay.attendance.length} of ${data.students.length} recorded` : "Loading attendance…"}
                </p>
              </div>
              {data.students.length === 0 ? <p className={styles.muted}>Attendance is available once students are assigned.</p> : (
                <ul className={styles.records}>
                  {data.students.map((student) => {
                    const recorded = selectedDay?.attendance.find(({ studentId }) => studentId === student.id)?.status;
                    return (
                      <li key={`${student.id}-${day}-${recorded}`}>
                        <form className={styles.recordForm} onSubmit={(event) => {
                          event.preventDefault();
                          const status = formText(new FormData(event.currentTarget), "status");
                          void run(() => accountMutation(`${classPath}/students/${student.id}/attendance`, { day, status }, "PUT"), "Attendance saved.");
                        }}>
                          <label className={styles.recordField}><span className="sr-only">Attendance for </span>{student.name}
                            <select className={fieldClass} name="status" defaultValue={recorded ?? ""} disabled={updating} required>
                              <option value="" disabled>Choose attendance</option>
                              {classAttendanceStatuses.map((status) => <option key={status} value={status}>{status[0].toUpperCase() + status.slice(1)}</option>)}
                            </select>
                          </label>
                          <button className={buttonClass} disabled={updating} aria-label={`Save attendance for ${student.name}`}>Save attendance</button>
                        </form>
                      </li>
                    );
                  })}
                </ul>
              )}
            </TeachingSection>
          )}
          {section === "lessons" && <TeachingSection section={sections[2]}>
            {data.lessons.length === 0 && <p className={styles.muted}>No lessons yet.</p>}
            {data.lessons.map((lesson) => (
              <details className={styles.details} key={lesson.id}>
                <summary>{lesson.title}</summary>
                <LessonEditor classPath={classPath} busy={busy} run={run} lesson={lesson} />
              </details>
            ))}
            <details className={styles.details}>
              <summary>New lesson</summary>
              <LessonEditor classPath={classPath} busy={busy} run={run} />
            </details>
          </TeachingSection>}
          {section === "assessments" && <TeachingSection section={sections[3]}>
            {data.assessments.length === 0 && <p className={styles.muted}>No assessments yet.</p>}
            {data.assessments.map((assessment) => (
              <details className={styles.details} key={assessment.id}>
                <summary>{assessment.title} · {assessment.maxPoints} points</summary>
                <AssessmentEditor classPath={classPath} busy={busy} run={run} assessment={assessment} />
              </details>
            ))}
            <details className={styles.details}>
              <summary>New assessment</summary>
              <AssessmentEditor classPath={classPath} busy={busy} run={run} />
            </details>
          </TeachingSection>}
          {section === "marks" && <TeachingSection section={sections[4]}>
            {data.assessments.length === 0 && <p className={styles.muted}>Create an assessment to record marks.</p>}
            {data.assessments.map((assessment) => (
              <details className={styles.details} key={assessment.id}>
                <summary>
                  <span>{assessment.title}</span>
                  <span className={styles.muted}>{assessment.marks.length} of {data.students.length} marked</span>
                </summary>
                {data.students.length === 0 ? <p className={styles.muted}>No students to mark yet.</p> : (
                  <ul className={styles.records}>
                    {data.students.map((student) => {
                      const points = assessment.marks.find(({ studentId }) => studentId === student.id)?.points;
                      return (
                        <li key={`${student.id}-${points}`}>
                          <form className={styles.recordForm} onSubmit={(event) => {
                            event.preventDefault();
                            const value = Number(formText(new FormData(event.currentTarget), "points"));
                            const path = `${classPath}/assessments/${assessment.id}/marks/${student.id}`;
                            void run(() => accountMutation(path, { points: value }, "PUT"), "Mark saved.");
                          }}>
                            <label className={styles.recordField}>Points for {student.name}
                              <input className={fieldClass} name="points" type="number" min={0} max={assessment.maxPoints} step={1} defaultValue={points} required />
                            </label>
                            <span className={styles.maximum}>of {assessment.maxPoints}</span>
                            <button className={buttonClass} disabled={busy} aria-label={`Save mark for ${student.name}`}>Save mark</button>
                          </form>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </details>
            ))}
          </TeachingSection>}
        </>
      )}
    </main>
  );
}
