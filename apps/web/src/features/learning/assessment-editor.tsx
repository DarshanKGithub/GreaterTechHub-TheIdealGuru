"use client";

import { assessmentKindLabels, type AssessmentDraft, type AssessmentKind } from "@tig/contracts";
import { useState, type FormEvent } from "react";
import { buttonClass, fieldClass, linkClass } from "@/components/account-ui";
import { dashboardPanel } from "@/components/dashboard-ui";

const blank: AssessmentDraft = {
  title: "", kind: "quiz", durationMinutes: null, passPercent: 70, maxAttempts: 3, required: false,
  questions: [{ id: "first-question", prompt: "", options: [{ id: "a", text: "" }, { id: "b", text: "" }], correctOptionId: "a" }],
};

type Question = AssessmentDraft["questions"][number];

export function AssessmentEditor({ saved, coaching, certified, busy, onSave, onPublish }: {
  saved?: AssessmentDraft;
  coaching?: boolean;
  certified?: boolean;
  busy: boolean;
  onSave: (draft: AssessmentDraft) => void;
  onPublish?: () => void;
}) {
  const [draft, setDraft] = useState<AssessmentDraft>(saved ?? (coaching
    ? { ...blank, kind: "mock_test", durationMinutes: 30, required: true }
    : certified ? { ...blank, kind: "assessment", required: true } : blank));
  const [dirty, setDirty] = useState(false);

  function change(values: Partial<AssessmentDraft>) {
    setDirty(true);
    setDraft((current) => ({ ...current, ...values }));
  }

  function question(id: string, update: (value: Question) => Question) {
    setDirty(true);
    setDraft((current) => ({ ...current, questions: current.questions.map((item) => item.id === id ? update(item) : item) }));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { title, kind, durationMinutes, passPercent, maxAttempts, required, questions } = draft;
    onSave({ title, kind, durationMinutes, passPercent, maxAttempts, required, questions });
  }

  return (
    <form className={`${dashboardPanel} space-y-5`} onSubmit={submit}>
      <h2 className="text-xl font-semibold">{saved ? "Edit assessment draft" : "New assessment"}</h2>
      <fieldset disabled={busy} className="space-y-5">
        <label className="block text-sm font-medium">Assessment title
          <input className={fieldClass} maxLength={140} required value={draft.title}
            onChange={(event) => change({ title: event.target.value })} />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-medium">Type
            <select className={fieldClass} value={draft.kind}
              onChange={(event) => change({ kind: event.target.value as AssessmentKind })}>
              {Object.entries(assessmentKindLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label className="block text-sm font-medium">Time limit in minutes
            <input className={fieldClass} type="number" min={1} max={180} required={coaching && draft.kind === "mock_test"}
              placeholder={coaching && draft.kind === "mock_test" ? undefined : "Untimed"} value={draft.durationMinutes ?? ""}
              onChange={(event) => change({ durationMinutes: event.target.value === "" ? null : Number(event.target.value) })} />
          </label>
          <label className="block text-sm font-medium">Pass mark (%)
            <input className={fieldClass} type="number" min={1} max={100} required value={draft.passPercent || ""}
              onChange={(event) => change({ passPercent: Number(event.target.value) })} />
          </label>
          <label className="block text-sm font-medium">Attempts per version
            <input className={fieldClass} type="number" min={1} max={10} required value={draft.maxAttempts || ""}
              onChange={(event) => change({ maxAttempts: Number(event.target.value) })} />
          </label>
        </div>
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={draft.required} onChange={(event) => change({ required: event.target.checked })} />
          Passing is required to complete the course
        </label>
        {draft.questions.map((item, index) => (
          <fieldset className="min-w-0 space-y-3 rounded-lg border border-slate-200 p-4" key={item.id}>
            <legend className="px-1 font-medium">Question {index + 1}</legend>
            <label className="block text-sm font-medium">Question text
              <textarea className={fieldClass} required maxLength={1000} rows={3} value={item.prompt}
                onChange={(event) => question(item.id, (current) => ({ ...current, prompt: event.target.value }))} />
            </label>
            {item.options.map((option, position) => (
              <div className="flex items-end gap-3" key={option.id}>
                <label className="min-w-0 flex-1 text-sm font-medium">Option {position + 1}
                  <input className={fieldClass} required maxLength={500} value={option.text} onChange={(event) =>
                    question(item.id, (current) => ({
                      ...current, options: current.options.map((entry) => entry.id === option.id ? { ...entry, text: event.target.value } : entry),
                    }))} />
                </label>
                {item.options.length > 2 && (
                  <button type="button" className={`${linkClass} pb-3 text-sm`} onClick={() => question(item.id, (current) => {
                    const options = current.options.filter((entry) => entry.id !== option.id);
                    return { ...current, options, correctOptionId: current.correctOptionId === option.id ? options[0].id : current.correctOptionId };
                  })}>Remove<span className="sr-only"> option {position + 1}</span></button>
                )}
              </div>
            ))}
            <label className="block text-sm font-medium">Correct answer
              <select className={fieldClass} value={item.correctOptionId} onChange={(event) =>
                question(item.id, (current) => ({ ...current, correctOptionId: event.target.value }))}>
                {item.options.map((option, position) => <option key={option.id} value={option.id}>Option {position + 1}</option>)}
              </select>
            </label>
            <div className="flex flex-wrap gap-4">
              <button className={linkClass} type="button" disabled={item.options.length >= 6} onClick={() => {
                const id = crypto.randomUUID();
                question(item.id, (current) => ({ ...current, options: [...current.options, { id, text: "" }] }));
              }}>Add option</button>
              {draft.questions.length > 1 && (
                <button className={linkClass} type="button" onClick={() => change({
                  questions: draft.questions.filter(({ id }) => id !== item.id),
                })}>Remove question {index + 1}</button>
              )}
            </div>
          </fieldset>
        ))}
        <div className="flex flex-wrap items-center gap-4">
          <button className={linkClass} type="button" disabled={draft.questions.length >= 60} onClick={() => change({
            questions: [...draft.questions, { id: crypto.randomUUID(), prompt: "", options: [{ id: "a", text: "" }, { id: "b", text: "" }], correctOptionId: "a" }],
          })}>Add question</button>
          <button className={buttonClass} disabled={!!saved && !dirty}>{saved ? "Save changes" : "Save draft"}</button>
          {onPublish && <button className={buttonClass} type="button" disabled={dirty} onClick={onPublish}>Publish assessment</button>}
        </div>
      </fieldset>
    </form>
  );
}
