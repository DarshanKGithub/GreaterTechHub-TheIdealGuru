"use client";

import type { AcademicProgramDraft, AdminCourse } from "@tig/contracts";
import { fieldClass } from "@/components/account-ui";

const subjectSlots = [1, 2, 3, 4];
const lectureSlots = [1, 2, 3, 4, 5, 6, 7, 8];

export function programFromForm(fields: FormData): AcademicProgramDraft {
  const value = (name: string) => String(fields.get(name) ?? "");
  return {
    startsOn: value("program-start"),
    examOpensAt: new Date(value("program-exam-open")).toISOString(),
    examClosesAt: new Date(value("program-exam-close")).toISOString(),
    resultsAt: value("program-results") ? new Date(value("program-results")).toISOString() : undefined,
    internshipStartsOn: value("program-internship"), previousSessionId: value("program-previous") || undefined,
    subjects: subjectSlots.map((subject) => ({
      title: value(`subject-${subject}`),
      lectures: lectureSlots.map((lecture) => ({
        title: value(`subject-${subject}-lecture-${lecture}-title`),
        content: value(`subject-${subject}-lecture-${lecture}-content`),
      })),
    })),
  };
}

export function AcademicProgramFields({ module, courses }: { module: string; courses: AdminCourse[] }) {
  const schooling = module === "schooling";
  return (
    <>
      <fieldset className="space-y-3 rounded-lg border border-slate-200 p-3">
        <legend className="px-1 font-medium">Academic calendar</legend>
        <p className="text-sm text-slate-600">
          ₹2,500 per {schooling ? "year" : "semester"}. The session ends ten calendar months after the start date.
          The exam takes place in month {schooling ? "9" : "5"}.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium">Session start date
            <input className={fieldClass} name="program-start" type="date" required />
          </label>
          <label className="block text-sm font-medium">Program exam opens
            <input className={fieldClass} name="program-exam-open" type="datetime-local" required />
          </label>
          <label className="block text-sm font-medium">Program exam closes
            <input className={fieldClass} name="program-exam-close" type="datetime-local" required />
          </label>
          <label className="block text-sm font-medium">Results release (optional)
            <input className={fieldClass} name="program-results" type="datetime-local" />
          </label>
          <label className="block text-sm font-medium">Internship start date
            <input className={fieldClass} name="program-internship" type="date" required />
          </label>
        </div>
        <label className="block text-sm font-medium">Previous session
          <select className={fieldClass} name="program-previous">
            <option value="">First session</option>
            {courses.filter((item) => item.module === module && item.program).map((item) =>
              <option key={item.id} value={item.id}>{item.title}</option>)}
          </select>
        </label>
        <p className="text-sm text-slate-600">If left blank, results are released when the exam closes. Internships run for two calendar months.</p>
        <p className="text-sm text-slate-600">Calendar dates use UTC. Exam and release times use this device’s time zone.</p>
      </fieldset>
      {subjectSlots.map((subject) => (
        <fieldset className="space-y-3 rounded-lg border border-slate-200 p-3" key={subject}>
          <legend className="px-1 font-medium">Subject {subject}</legend>
          <label className="block text-sm font-medium">Subject name
            <input className={fieldClass} name={`subject-${subject}`} maxLength={120} required />
          </label>
          {lectureSlots.map((lecture) => (
            <fieldset className="space-y-2 border-t border-slate-200 pt-2" key={lecture}>
              <legend className="px-1 text-sm font-medium">Lecture {lecture}</legend>
              <label className="block text-sm">Lecture title
                <input className={fieldClass} name={`subject-${subject}-lecture-${lecture}-title`} maxLength={140} required />
              </label>
              <label className="block text-sm">Lecture content
                <textarea className={fieldClass} name={`subject-${subject}-lecture-${lecture}-content`} maxLength={6000} rows={3} required />
              </label>
            </fieldset>
          ))}
        </fieldset>
      ))}
    </>
  );
}
