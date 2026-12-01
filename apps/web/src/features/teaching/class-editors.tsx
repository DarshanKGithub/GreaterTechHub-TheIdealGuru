"use client";

import type { ClassAssessment, ClassLesson } from "@tig/contracts";
import { buttonClass, fieldClass } from "@/components/account-ui";
import { accountMutation } from "@/lib/auth-api";
import { formText } from "./class-ui";

type EditorProps = {
  classPath: string;
  busy: boolean;
  run: (action: () => Promise<unknown>, message: string, clear?: HTMLFormElement) => Promise<void>;
};

export function LessonEditor({ classPath, busy, run, lesson }: EditorProps & { lesson?: ClassLesson }) {
  return <form className="mt-3 space-y-2" onSubmit={(event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const path = `${classPath}/lessons${lesson ? `/${lesson.id}` : ""}`;
    const input = { title: formText(fields, "title"), content: formText(fields, "content") };
    void run(() => accountMutation(path, input, lesson ? "PATCH" : "POST"), "Lesson saved.", lesson ? undefined : form);
  }}>
    <label className="block">Lesson title<input className={fieldClass} name="title" defaultValue={lesson?.title} maxLength={140} required /></label>
    <label className="block">Lesson content
      <textarea className={fieldClass} name="content" defaultValue={lesson?.content} maxLength={6000} rows={3} required />
    </label>
    <button className={buttonClass} disabled={busy}>{lesson ? "Save lesson changes" : "Add lesson"}</button>
  </form>;
}

export function AssessmentEditor({ classPath, busy, run, assessment }: EditorProps & { assessment?: ClassAssessment }) {
  return <form className="mt-3 space-y-2" onSubmit={(event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const path = `${classPath}/assessments${assessment ? `/${assessment.id}` : ""}`;
    const input = {
      title: formText(fields, "title"),
      instructions: formText(fields, "instructions"),
      dueOn: formText(fields, "due") || null,
      ...(assessment ? {} : { maxPoints: Number(formText(fields, "maxPoints")) }),
    };
    void run(() => accountMutation(path, input, assessment ? "PATCH" : "POST"), "Assessment saved.", assessment ? undefined : form);
  }}>
    <label className="block">Assessment title
      <input className={fieldClass} name="title" defaultValue={assessment?.title} maxLength={140} required />
    </label>
    <label className="block">Assessment instructions
      <textarea className={fieldClass} name="instructions" defaultValue={assessment?.instructions} maxLength={6000} rows={3} required />
    </label>
    <div className="grid gap-3 sm:grid-cols-2">
      {!assessment && <label>Maximum points<input className={fieldClass} name="maxPoints" type="number" min={1} max={1000} step={1} required /></label>}
      <label>Due date (optional)<input className={fieldClass} name="due" type="date" defaultValue={assessment?.dueOn ?? ""} /></label>
    </div>
    <button className={buttonClass} disabled={busy}>{assessment ? "Save assessment changes" : "Add assessment"}</button>
  </form>;
}
