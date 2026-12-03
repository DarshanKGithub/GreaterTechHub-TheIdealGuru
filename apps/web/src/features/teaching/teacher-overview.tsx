"use client";

import type { ClassSummary, TeacherOverview } from "@tig/contracts";
import Link from "@/components/site-link";
import { WorkspaceState } from "@/components/workspace-state";
import { formatDueDate } from "@/features/dashboards/due-date";
import styles from "@/features/dashboards/overview.module.css";
import { formatDate } from "@/features/membership/payment-ui";
import { useClassData } from "./class-ui";
import { UpcomingLiveSessions } from "./live-sessions";

function AssignedClasses({ classes }: { classes: ClassSummary[] }) {
  if (!classes.length) return <p className={styles.muted}>Your classes will appear here after an administrator assigns them.</p>;
  return <ul className={styles.rows}>
    {classes.map(({ id, title, studentCount }) => (
      <li className={styles.row} key={id}>
        <Link className={styles.rowTitle} href={`/teacher/classes/${id}`}>{title}</Link>
        <span className={styles.tag}>{studentCount} {studentCount === 1 ? "student" : "students"}</span>
      </li>
    ))}
  </ul>;
}

export function TeacherDashboard() {
  const { data, loadError, retry } = useClassData<TeacherOverview>("/teacher/overview");
  const next = data?.pendingMarks[0];
  return (
    <main className={styles.overview} id="main-content" tabIndex={-1}>
      <header className={styles.hero}>
        <div>
          <h1>Teacher dashboard</h1>
          <p>{data ? `${data.classes.length} assigned ${data.classes.length === 1 ? "class" : "classes"}` : "Review your teaching work."}</p>
          {next && <p className="mt-2">{next.classTitle} · {next.title}</p>}
        </div>
        <Link className={styles.primary} href={next ? `/teacher/classes/${next.classId}/marks` : "/teacher/classes"}>
          {next ? "Record marks" : "Open my classes"} <span className="ml-2" aria-hidden="true">↗</span>
        </Link>
      </header>
      {loadError ? <WorkspaceState title="Teaching overview couldn’t load" description={loadError} onRetry={retry} />
        : !data ? <p role="status" className={styles.panel}>Loading teaching overview…</p> : (
          <div className={styles.grid}>
            <UpcomingLiveSessions sessions={data.upcomingSessions} teacher />
            <section className={styles.panel} aria-labelledby="teacher-marks">
              <h2 id="teacher-marks">Marks to record</h2>
              {!data.pendingMarks.length ? <p className={`${styles.muted} mt-2`}>No marks to record for assessments due today or earlier, or without a due date.</p>
                : <ul className={styles.rows}>
                  {data.pendingMarks.map(({ id, classId, classTitle, title, missing, dueOn }) => <li key={id} className={styles.row}>
                    <div>
                      <Link className={styles.rowTitle} href={`/teacher/classes/${classId}/marks`}>{title}</Link>
                      <p className={styles.muted}>{classTitle}{dueOn && <> · Due <time dateTime={dueOn}>{formatDueDate(dueOn)}</time></>}</p>
                    </div>
                    <span className={styles.tag}>{missing} {missing === 1 ? "mark" : "marks"} to record</span>
                  </li>)}
                </ul>}
            </section>
            <section className={styles.panel} aria-labelledby="teacher-upcoming">
              <h2 id="teacher-upcoming">Upcoming assessments</h2>
              {!data.upcoming.length ? <p className={`${styles.muted} mt-2`}>No upcoming assessment deadlines in your assigned classes.</p>
                : <ul className={styles.rows}>
                  {data.upcoming.map(({ id, classId, classTitle, title, dueOn }) => <li key={id} className={styles.row}>
                    <div><Link className={styles.rowTitle} href={`/teacher/classes/${classId}/assessments`}>{title}</Link>
                      <p className={styles.muted}>{classTitle}</p></div>
                    <time className={styles.tag} dateTime={dueOn}>{formatDueDate(dueOn)}</time>
                  </li>)}
                </ul>}
            </section>
            <section className={styles.panel} aria-labelledby="teacher-assigned">
              <div className={styles.sectionHead}>
                <h2 id="teacher-assigned">Assigned classes</h2>
                <Link className={styles.rowTitle} href="/teacher/classes">All classes</Link>
              </div>
              <AssignedClasses classes={data.classes.slice(0, 5)} />
            </section>
            <section className={styles.panel} aria-labelledby="teacher-activity">
              <h2 id="teacher-activity">Recent class activity</h2>
              {!data.activity.length ? <p className={`${styles.muted} mt-2`}>Lessons and assessments you create for assigned classes will appear here.</p>
                : <ul className={styles.rows}>
                  {data.activity.map(({ id, classId, classTitle, title, kind, createdAt }) => <li key={`${kind}/${id}`} className={styles.row}>
                    <div>
                      <Link className={styles.rowTitle} href={`/teacher/classes/${classId}/${kind === "lesson" ? "lessons" : "assessments"}`}>{title}</Link>
                      <p className={styles.muted}>{classTitle} · {kind === "lesson" ? "Lesson" : "Assessment"}</p>
                    </div>
                    <time className={styles.muted} dateTime={createdAt}>{formatDate(createdAt)}</time>
                  </li>)}
                </ul>}
            </section>
          </div>
        )}
    </main>
  );
}

export function TeacherClasses() {
  const { data, loadError, retry } = useClassData<ClassSummary[]>("/teacher/classes");
  return <main className={styles.overview} id="main-content" tabIndex={-1}>
    <header className={styles.hero}><div><h1>My Classes</h1><p>Open an assigned class to manage its lessons, assessments, and records.</p></div></header>
    {loadError ? <WorkspaceState title="Assigned classes couldn’t load" description={loadError} onRetry={retry} />
      : <section className={styles.panel}>
        <h2>Assigned classes</h2>
        {data ? <AssignedClasses classes={data} /> : <p className={`${styles.muted} mt-2`} role="status">Loading classes…</p>}
      </section>}
  </main>;
}
