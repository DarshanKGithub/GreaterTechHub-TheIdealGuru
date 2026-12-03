import type { Enrollment, MemberDashboard, StudentDashboardLearning } from "@tig/contracts";
import Link from "@/components/site-link";
import { categoryLabels } from "@/features/membership/labels";
import { formatDate } from "@/features/membership/payment-ui";
import { UpcomingLiveSessions } from "@/features/teaching/live-sessions";
import { formatDueDate } from "./due-date";
import styles from "./overview.module.css";

function coursePath(enrollment: Enrollment) {
  return `/learning/my/${enrollment.id}${enrollment.course.talentHunt ? "/assessments" : ""}`;
}

export function StudentHome({ dashboard, learning }: { dashboard: MemberDashboard; learning: StudentDashboardLearning }) {
  const active = learning.enrollments.filter((item) => item.status === "active" && item.canOpenLessons);
  const started = learning.attempts.find(({ attempt }) => attempt.status === "started");
  const upcoming = learning.upcomingClassAssessments ?? [];
  const [due] = upcoming;
  const [classroom] = learning.classes;
  const [resume] = dashboard.resumes;
  const membership = dashboard.memberships.find(({ mode, status }) => status === "active" &&
    (!dashboard.checkoutMode || mode === dashboard.checkoutMode));
  const next = started ? { title: started.attempt.title, label: "Resume assessment",
    href: `/learning/my/${started.enrollmentId}/assessments/${started.attempt.id}` }
    : due ? { title: due.title, label: "View class assessment", href: `/classes/${due.classId}` }
      : active[0] ? { title: active[0].course.title, label: "Continue learning", href: coursePath(active[0]) }
        : classroom ? { title: classroom.title, label: "Open class", href: `/classes/${classroom.id}` }
          : { title: "Choose a course to start learning.", label: "Browse courses", href: "/learning" };
  const courseResults = learning.attempts.flatMap((item) => item.attempt.result ? [{ ...item, result: item.attempt.result }] : [])
    .sort((a, b) => b.result.submittedAt.localeCompare(a.result.submittedAt));
  const classResults = learning.classAssessments.filter(({ points }) => points !== null);

  return (
    <main className={styles.overview} id="main-content" tabIndex={-1}>
      <header className={styles.hero}>
        <div>
          <h1>Student dashboard</h1>
          <p>Welcome back, <strong>{dashboard.account.name}</strong></p>
          <p className="mt-2">{next.title}</p>
        </div>
        <Link href={next.href} className={styles.primary}>{next.label} <span className="ml-2" aria-hidden="true">↗</span></Link>
      </header>

      <div className={styles.grid}>
        <UpcomingLiveSessions sessions={learning.upcomingSessions} />
        <section className={styles.panel} aria-labelledby="student-upcoming">
          <div className={styles.sectionHead}>
            <h2 id="student-upcoming">Upcoming assessments</h2>
            <Link className={styles.rowTitle} href="/classes">My classes</Link>
          </div>
          {upcoming.length ? <ul className={styles.rows}>
            {upcoming.map(({ id, title, classTitle, classId, dueOn }) => (
              <li className={styles.row} key={id}>
                <div><Link className={styles.rowTitle} href={`/classes/${classId}`}>{title}</Link>
                  <p className={styles.muted}>{classTitle}</p></div>
                {dueOn && <time className={styles.tag} dateTime={dueOn}>{formatDueDate(dueOn)}</time>}
              </li>
            ))}
          </ul> : <p className={styles.muted}>No upcoming assessments with a due date.</p>}
        </section>

        <section className={styles.panel} aria-labelledby="student-learning-progress">
          <div className={styles.sectionHead}>
            <h2 id="student-learning-progress">Learning progress</h2>
            <Link className={styles.rowTitle} href="/learning/my">My courses</Link>
          </div>
          {active.length ? <ul className={styles.rows}>
            {active.map((entry) => (
              <li className={styles.row} key={entry.id}>
                <div><Link className={styles.rowTitle} href={coursePath(entry)}>{entry.course.title}</Link>
                  {entry.course.lessonCount > 0 ? <>
                    <p className={styles.muted}>{entry.completedLessons} of {entry.course.lessonCount} lessons completed</p>
                    <progress className={styles.progress} aria-label={`${entry.course.title} lesson progress`}
                      value={entry.completedLessons} max={entry.course.lessonCount} />
                  </> : <p className={styles.muted}>{entry.course.talentHunt ? "Competition and assessments" : "Course materials"}</p>}
                </div>
              </li>
            ))}
          </ul> : <p className={styles.muted}>Your active courses will appear here when you enroll.</p>}
        </section>

        <section className={styles.panel} aria-labelledby="student-recent-results">
          <div className={styles.sectionHead}>
            <h2 id="student-recent-results">Recent results</h2>
            <Link className={styles.rowTitle} href="/dashboard/results">All results</Link>
          </div>
          {courseResults.length || classResults.length ? <ul className={styles.rows}>
            {courseResults.slice(0, 3).map(({ enrollmentId, courseTitle, attempt, result }) => (
              <li className={styles.row} key={attempt.id}>
                <div><Link className={styles.rowTitle} href={`/learning/my/${enrollmentId}/assessments/${attempt.id}`}>{attempt.title}</Link>
                  <p className={styles.muted}>{courseTitle}</p></div>
                <span className={styles.tag}>{result.scorePercent}%</span>
              </li>
            ))}
            {classResults.slice(0, 3).map(({ id, title, classId, classTitle, points, maxPoints }) => (
              <li className={styles.row} key={id}>
                <div><Link className={styles.rowTitle} href={`/classes/${classId}`}>{title}</Link>
                  <p className={styles.muted}>{classTitle}</p></div>
                <span className={styles.tag}>{points} of {maxPoints} points</span>
              </li>
            ))}
          </ul> : <p className={styles.muted}>Published course results and class marks will appear here.</p>}
        </section>

        <section className={styles.panel} aria-labelledby="student-documents">
          <h2 id="student-documents" className="mb-3">Membership & resume</h2>
          <div className={styles.accountDetails}>
            <div>
              <Link href="/dashboard/membership" className={styles.rowTitle}>{membership
                ? `${categoryLabels[membership.pricing.category]} membership` : "Membership"}</Link>
              <p className={styles.muted}>{membership
                ? `Active membership${membership.mode === "test" ? " · Test mode" : ""} · Until ${formatDate(membership.endsAt)}`
                : "View your membership and exam status."}</p>
            </div>
            <div>
              <Link href={resume ? `/resumes/${resume.id}` : "/resumes"} className={styles.rowTitle}>{resume?.title ?? "Resume Builder"}</Link>
              <p className={styles.muted}>{resume ? `Updated ${formatDate(resume.updatedAt)}` : "Create or manage your resumes."}</p>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
