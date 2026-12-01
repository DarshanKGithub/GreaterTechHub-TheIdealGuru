"use client";

import type { ClassRoster, ClassSummary } from "@tig/contracts";
import Link from "@/components/site-link";
import { buttonClass, fieldClass, linkClass } from "@/components/account-ui";
import { DashboardShell, dashboardPanel } from "@/components/dashboard-ui";
import { accountMutation } from "@/lib/auth-api";
import { ClassFeedback, ClassList, formText, useClassData } from "./class-ui";

const path = "/admin/classes";

export function AdminClasses() {
  const { data, loadError, notice, busy, run } = useClassData<ClassSummary[]>(path);
  return (
    <DashboardShell title="Manage classes" navigation={<Link className={linkClass} href="/admin">Admin dashboard</Link>}>
      <ClassFeedback loading={!data} loadError={loadError} notice={notice} />
      {data && <>
        <form className={`${dashboardPanel} space-y-3`} onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const fields = new FormData(form);
          void run(() => accountMutation(path, { title: formText(fields, "title"), teacherEmail: formText(fields, "teacher") }), "Class created.", form);
        }}>
          <h2 className="text-lg font-semibold">Create a class</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <label>Class name<input className={fieldClass} name="title" maxLength={140} required /></label>
            <label>Teacher email<input className={fieldClass} name="teacher" type="email" maxLength={254} required /></label>
          </div>
          <button className={buttonClass} disabled={busy}>Create class</button>
        </form>
        <ClassList classes={data} base={path} empty="Create a class to assign a teacher and enroll students." />
      </>}
    </DashboardShell>
  );
}

export function AdminClass({ id }: { id: string }) {
  const classPath = `${path}/${encodeURIComponent(id)}`;
  const { data, loadError, notice, busy, run } = useClassData<ClassRoster>(classPath);
  return (
    <DashboardShell title={data?.classroom.title ?? "Class assignments"} navigation={<Link className={linkClass} href={path}>Manage classes</Link>}>
      <ClassFeedback loading={!data} loadError={loadError} notice={notice} />
      {data && <>
        <form className={`${dashboardPanel} space-y-3`} onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const teacherEmail = formText(new FormData(form), "teacher");
          void run(() => accountMutation(`${classPath}/teacher`, { teacherEmail }, "PUT"), "Teacher assigned.", form);
        }}>
          <h2 className="text-lg font-semibold">Teacher assignment</h2>
          <p>Assigned teacher <strong>{data.classroom.teacher.name}</strong></p>
          <label className="block max-w-md">Replacement teacher email<input className={fieldClass} type="email" name="teacher" maxLength={254} required /></label>
          <button className={buttonClass} disabled={busy}>Assign teacher</button>
        </form>
        <section className={`${dashboardPanel} space-y-4`}>
          <h2 className="text-lg font-semibold">Students</h2>
          <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const studentEmail = formText(new FormData(form), "student");
            void run(() => accountMutation(`${classPath}/students`, { studentEmail }, "PUT"), "Student added.", form);
          }}>
            <label className="min-w-0 flex-1">Student email<input className={fieldClass} type="email" name="student" maxLength={254} required /></label>
            <button className={buttonClass} disabled={busy}>Add student</button>
          </form>
          {data.students.length === 0 ? <p>No students assigned.</p> : <ul className="divide-y divide-slate-100">
            {data.students.map((student) => <li className="flex flex-wrap items-center justify-between gap-2 py-2" key={student.id}>
              <span className="break-words">{student.name}</span>
              <button className={linkClass} type="button" disabled={busy} aria-label={`Remove ${student.name} from class`}
                onClick={() => void run(() => accountMutation(`${classPath}/students/${student.id}`, {}, "DELETE"), "Student removed.")}>Remove</button>
            </li>)}
          </ul>}
        </section>
      </>}
    </DashboardShell>
  );
}
