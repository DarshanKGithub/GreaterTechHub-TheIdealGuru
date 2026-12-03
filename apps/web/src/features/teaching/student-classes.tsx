"use client";

import type { StudentClass } from "@tig/contracts";
import Link from "@/components/site-link";
import { linkClass } from "@/components/account-ui";
import { DashboardShell, dashboardPanel } from "@/components/dashboard-ui";
import { ClassFeedback, ClassList, useClassData } from "./class-ui";
import { StudentLiveSessions } from "./live-sessions";

export function StudentClasses() {
  const { data, loadError } = useClassData<StudentClass["classroom"][]>("/me/classes");
  return <DashboardShell title="My classes" navigation={<Link className={linkClass} href="/dashboard">Member dashboard</Link>}>
    <ClassFeedback loading={!data} loadError={loadError} />
    {data && <ClassList classes={data} base="/classes" empty="Your assigned classes will appear here." />}
  </DashboardShell>;
}

export function StudentClassPage({ id }: { id: string }) {
  const { data, loadError } = useClassData<StudentClass>(`/me/classes/${encodeURIComponent(id)}`);
  return <DashboardShell title={data?.classroom.title ?? "My class"} navigation={<Link className={linkClass} href="/classes">My classes</Link>}>
    <ClassFeedback loading={!data} loadError={loadError} />
    {data && <>
      <p>Teacher <strong>{data.classroom.teacher.name}</strong></p>
      <StudentLiveSessions classId={id} />
      <section className={`${dashboardPanel} space-y-3`}>
        <h2 className="text-xl font-semibold">Lessons</h2>
        {data.lessons.length === 0 && <p>No lessons posted yet.</p>}
        {data.lessons.map((lesson) => <details key={lesson.id}>
          <summary className="cursor-pointer break-words font-medium">{lesson.title}</summary>
          <p className="mt-2 whitespace-pre-wrap break-words">{lesson.content}</p>
        </details>)}
      </section>
      <section className={`${dashboardPanel} space-y-3`}>
        <h2 className="text-xl font-semibold">Assessments</h2>
        {data.assessments.length === 0 && <p>No assessments posted yet.</p>}
        {data.assessments.map((assessment) => <div className="space-y-1 border-t border-slate-100 pt-3" key={assessment.id}>
          <h3 className="break-words font-medium">{assessment.title}</h3>
          <p className="whitespace-pre-wrap break-words">{assessment.instructions}</p>
          {assessment.dueOn && <p>Due <time dateTime={assessment.dueOn}>{assessment.dueOn}</time></p>}
          <p>{assessment.points === null ? "Mark pending" : `Your mark ${assessment.points} of ${assessment.maxPoints}`}</p>
        </div>)}
      </section>
      <section className={`${dashboardPanel} space-y-3`}>
        <h2 className="text-xl font-semibold">Recent attendance</h2>
        {data.attendance.length === 0 ? <p>No attendance recorded yet.</p> : <ul className="space-y-2">
          {data.attendance.map(({ day, status }) => <li key={day}><time dateTime={day}>{day}</time> · {status}</li>)}
        </ul>}
      </section>
    </>}
  </DashboardShell>;
}
