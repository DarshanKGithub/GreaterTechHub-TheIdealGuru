"use client";

import { classAttendanceStatuses, type ClassSummary, type TeacherClass } from "@tig/contracts";
import Link from "@/components/site-link";
import { useState } from "react";
import { buttonClass, fieldClass, linkClass } from "@/components/account-ui";
import { DashboardShell, dashboardPanel } from "@/components/dashboard-ui";
import { accountMutation } from "@/lib/auth-api";
import { ClassFeedback, ClassList, formText, useClassData } from "./class-ui";
import { AssessmentEditor, LessonEditor } from "./class-editors";

const base = "/teacher/classes";

export function TeacherDashboard() {
  const { data, loadError } = useClassData<ClassSummary[]>(base);
  return <DashboardShell title="Teacher dashboard" navigation={<Link className={linkClass} href="/dashboard/settings">Account settings</Link>}>
    <ClassFeedback loading={!data} loadError={loadError} />
    {data && <ClassList classes={data} base={base} empty="Your assigned classes will appear here." />}
  </DashboardShell>;
}

const today = () => new Date().toISOString().slice(0, 10);

export function TeacherClassPage({ id }: { id: string }) {
  const classPath = `${base}/${encodeURIComponent(id)}`;
  const [day, setDay] = useState(today);
  const { data, loadError, notice, busy, run } = useClassData<TeacherClass>(`${classPath}?day=${day}`);
  return (
    <DashboardShell title={data?.classroom.title ?? "Teaching class"} navigation={<Link className={linkClass} href="/teacher">Teacher dashboard</Link>}>
      <ClassFeedback loading={!data} loadError={loadError} notice={notice} />
      {data && <>
        <section className={`${dashboardPanel} space-y-4`}>
          <h2 className="text-xl font-semibold">Attendance</h2>
          <label className="block max-w-xs">Attendance date
            <input className={fieldClass} type="date" value={day} max={today()} disabled={busy}
              onChange={(event) => { if (event.target.value) setDay(event.target.value); }} />
          </label>
          {data.students.length === 0 ? <p>No students have been assigned to this class.</p> :
            <ul className="divide-y divide-slate-100">
              {data.students.map((student) => {
                const status = data.attendance.find(({ studentId }) => studentId === student.id)?.status;
                return <li className="py-3" key={`${student.id}-${day}-${status}`}>
                  <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
                    event.preventDefault();
                    const status = formText(new FormData(event.currentTarget), "status");
                    void run(() => accountMutation(`${classPath}/students/${student.id}/attendance`, { day, status }, "PUT"), "Attendance saved.");
                  }}>
                    <label className="min-w-0 flex-1">Attendance for {student.name}
                      <select className={fieldClass} name="status" defaultValue={status ?? ""} required>
                        <option value="" disabled>Choose attendance</option>
                        {classAttendanceStatuses.map((item) => <option className="capitalize" key={item} value={item}>{item}</option>)}
                      </select>
                    </label>
                    <button className={buttonClass} disabled={busy} aria-label={`Save attendance for ${student.name}`}>Save attendance</button>
                  </form>
                </li>;
              })}
            </ul>}
        </section>
        <section className={`${dashboardPanel} space-y-4`}>
          <h2 className="text-xl font-semibold">Lessons</h2>
          <LessonEditor classPath={classPath} busy={busy} run={run} />
          {data.lessons.map((lesson) => (
            <details className="rounded-lg border border-slate-200 p-3" key={lesson.id}>
              <summary className="cursor-pointer break-words font-medium">{lesson.title}</summary>
              <LessonEditor classPath={classPath} busy={busy} run={run} lesson={lesson} />
            </details>
          ))}
        </section>
        <section className={`${dashboardPanel} space-y-4`}>
          <h2 className="text-xl font-semibold">Assessments</h2>
          <AssessmentEditor classPath={classPath} busy={busy} run={run} />
          {data.assessments.map((assessment) => (
            <details className="rounded-lg border border-slate-200 p-3" key={assessment.id}>
              <summary className="cursor-pointer break-words font-medium">{assessment.title} · {assessment.maxPoints} points</summary>
              <AssessmentEditor classPath={classPath} busy={busy} run={run} assessment={assessment} />
              <ul className="mt-3 divide-y divide-slate-100">
                {data.students.map((student) => {
                  const points = assessment.marks.find(({ studentId }) => studentId === student.id)?.points;
                  return <li className="py-3" key={`${student.id}-${points}`}>
                    <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
                      event.preventDefault();
                      const value = Number(formText(new FormData(event.currentTarget), "points"));
                      const path = `${classPath}/assessments/${assessment.id}/marks/${student.id}`;
                      void run(() => accountMutation(path, { points: value }, "PUT"), "Mark saved.");
                    }}>
                      <label>Points for {student.name}
                        <input className={fieldClass} name="points" type="number" min={0} max={assessment.maxPoints} step={1} defaultValue={points} required />
                      </label>
                      <button className={buttonClass} disabled={busy} aria-label={`Save mark for ${student.name}`}>Save mark</button>
                    </form>
                  </li>;
                })}
              </ul>
            </details>
          ))}
        </section>
      </>}
    </DashboardShell>
  );
}
