import type { StudentDashboardLearning } from "@tig/contracts";
import Link from "@/components/site-link";
import { linkClass } from "@/components/account-ui";
import { dashboardPanel } from "@/components/dashboard-ui";
import { formatDate } from "@/features/membership/payment-ui";

export function StudentResults({ learning }: { learning: StudentDashboardLearning }) {
  const { attempts, classAssessments } = learning;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className={dashboardPanel}>
        <h2 className="text-lg font-semibold">Recent course assessments</h2>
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
        <h2 className="text-lg font-semibold">Recent class assessments</h2>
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
  );
}
