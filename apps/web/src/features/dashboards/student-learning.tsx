import { learningModuleLabels, type StudentDashboardLearning } from "@tig/contracts";
import Link from "@/components/site-link";
import { linkClass } from "@/components/account-ui";
import { dashboardPanel } from "@/components/dashboard-ui";
import { formatDate } from "@/features/membership/payment-ui";

export function StudentLearning({ learning }: { learning: StudentDashboardLearning }) {
  const { enrollments, classes, attempts, classAssessments } = learning;
  return (
    <section aria-labelledby="student-learning" className="space-y-3">
      <h2 id="student-learning" className="text-xl font-semibold">Learning overview</h2>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className={dashboardPanel}>
          <h3 className="text-lg font-semibold">Enrolled courses</h3>
          {!enrollments.length && <p className="mt-2 text-sm">Your enrolled courses will appear here.</p>}
          <ul className="divide-y divide-slate-100">
            {enrollments.map(({ id, course, status, completedLessons, passedRequiredAssessments, requiredAssessments }) => (
              <li className="space-y-1 py-3 text-sm" key={id}>
                <Link className={linkClass} href={`/learning/my/${id}${course.talentHunt ? "/assessments" : ""}`}>{course.title}</Link>
                <p>{learningModuleLabels[course.module]}{status === "completed" && " · Complete"}</p>
                {course.lessonCount > 0 && <p>{completedLessons} of {course.lessonCount} lessons completed</p>}
                {requiredAssessments > 0 && <p>{passedRequiredAssessments} of {requiredAssessments} required assessments passed</p>}
                {!course.talentHunt && <Link className={linkClass} href={`/learning/my/${id}/assessments`}>Assessments for {course.title}</Link>}
              </li>
            ))}
          </ul>
          <Link className={`${linkClass} mt-3 inline-block text-sm`} href="/learning/my">All enrollments</Link>
        </section>
        <section className={dashboardPanel}>
          <h3 className="text-lg font-semibold">Assigned classes</h3>
          {!classes.length && <p className="mt-2 text-sm">Your assigned classes will appear here.</p>}
          <ul className="divide-y divide-slate-100">
            {classes.map(({ id, title, teacher }) => (
              <li className="space-y-1 py-3 text-sm" key={id}>
                <Link className={linkClass} href={`/classes/${id}`}>{title}</Link>
                <p>{teacher.name}</p>
              </li>
            ))}
          </ul>
          <Link className={`${linkClass} mt-3 inline-block text-sm`} href="/classes">All assigned classes</Link>
        </section>
        <section className={dashboardPanel}>
          <h3 className="text-lg font-semibold">Recent course assessments</h3>
          {!attempts.length && <p className="mt-2 text-sm">Your course assessment attempts and results will appear here.</p>}
          <ul className="divide-y divide-slate-100">
            {attempts.map(({ enrollmentId, courseTitle, attempt }) => (
              <li className="space-y-1 py-3 text-sm" key={attempt.id}>
                <Link className={linkClass} href={`/learning/my/${enrollmentId}/assessments/${attempt.id}`}>{attempt.title}</Link>
                <p>{courseTitle}</p>
                {attempt.result ? <p>{attempt.result.scorePercent}% · {attempt.result.passed ? "Passed" : "Below pass mark"}</p>
                  : <p>{attempt.status === "graded" && attempt.resultsAt ? `Results release ${formatDate(attempt.resultsAt)}`
                    : attempt.status === "started" ? "In progress" : attempt.status === "expired" ? "Expired" : "Submitted"}</p>}
              </li>
            ))}
          </ul>
        </section>
        <section className={dashboardPanel}>
          <h3 className="text-lg font-semibold">Recent class assessments</h3>
          {!classAssessments.length && <p className="mt-2 text-sm">Assessments posted by your teachers will appear here.</p>}
          <ul className="divide-y divide-slate-100">
            {classAssessments.map(({ id, classId, classTitle, title, dueOn, points, maxPoints }) => (
              <li className="space-y-1 py-3 text-sm" key={id}>
                <Link className={linkClass} href={`/classes/${classId}`}>{title}</Link>
                <p>{classTitle} · {points === null ? "Mark pending" : `${points} of ${maxPoints} points`}</p>
                {dueOn && <p>Due <time dateTime={dueOn}>{dueOn}</time></p>}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </section>
  );
}
