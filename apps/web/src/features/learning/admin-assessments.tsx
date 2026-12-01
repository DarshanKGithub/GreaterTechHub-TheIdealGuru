"use client";

import type { AdminAssessment, AssessmentDraft, CoachingCategory } from "@tig/contracts";
import Link from "@/components/site-link";
import { useEffect, useState } from "react";
import { buttonClass, linkClass, Notice } from "@/components/account-ui";
import { DashboardShell, dashboardPanel } from "@/components/dashboard-ui";
import { accountGet, accountMutation, errorMessage } from "@/lib/auth-api";
import { AssessmentEditor } from "./assessment-editor";

type Bank = { courseTitle: string; certified: boolean; coachingCategory?: CoachingCategory; assessments: AdminAssessment[] };

export function AdminAssessments({ courseId }: { courseId: string }) {
  const [bank, setBank] = useState<Bank>();
  const [selected, setSelected] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ message: string; error?: boolean }>();
  const path = `/admin/courses/${courseId}/assessments`;
  const editor = bank?.assessments.find((item) => item.id === selected);

  useEffect(() => {
    let mounted = true;
    accountGet<Bank>(path).then((data) => { if (mounted) setBank(data); })
      .catch((cause: unknown) => { if (mounted) setNotice({ message: errorMessage(cause), error: true }); });
    return () => { mounted = false; };
  }, [path]);

  async function change(endpoint: string, body: object, success: string, method: "POST" | "PUT" = "POST") {
    setBusy(true);
    setNotice(undefined);
    try {
      const assessment = await accountMutation<AdminAssessment>(endpoint, body, method);
      setBank((current) => {
        if (!current) return current;
        const items = current.assessments;
        return {
          ...current, assessments: items.some(({ id }) => id === assessment.id)
            ? items.map((item) => item.id === assessment.id ? assessment : item) : [...items, assessment],
        };
      });
      setSelected(assessment.id);
      setNotice({ message: success });
    } catch (cause) {
      setNotice({ message: errorMessage(cause), error: true });
    } finally {
      setBusy(false);
    }
  }

  function save(draft: AssessmentDraft) {
    if (!editor?.draft) return void change(path, draft, "Assessment draft saved.");
    const { version, revision } = editor.draft;
    void change(`${path}/${editor.id}/draft`, { draft, version, revision }, "Assessment draft updated.", "PUT");
  }

  function publish() {
    if (!editor?.draft) return;
    const { version, revision } = editor.draft;
    void change(`${path}/${editor.id}/publish`, { version, revision }, "Assessment published.");
  }

  return (
    <DashboardShell title={bank ? `Assessments for ${bank.courseTitle}` : "Manage assessments"} navigation={
      <Link className={linkClass} href="/admin/courses">Manage courses</Link>
    }>
      {notice && <Notice {...notice} />}
      {!bank && !notice && <p role="status">Loading assessments…</p>}
      {bank && (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <section className={`${dashboardPanel} space-y-4`} aria-labelledby="managed-assessments">
            <h2 className="text-xl font-semibold" id="managed-assessments">Course assessments</h2>
            {bank.coachingCategory && <p className="text-sm text-slate-600">Publish a required timed mock test before publishing the course.</p>}
            {bank.certified && <p className="text-sm text-slate-600">Certified courses require at least one published assessment marked as required.</p>}
            <button className={buttonClass} type="button" disabled={busy} onClick={() => setSelected(undefined)}>New assessment</button>
            {bank.assessments.length === 0 && <p>No assessments have been created.</p>}
            <ul className="space-y-3">
              {bank.assessments.map((item) => (
                <li className="space-y-1 border-t border-slate-200 pt-3" key={item.id}>
                  <button className={`${linkClass} break-words text-left`} type="button" disabled={busy}
                    aria-current={selected === item.id ? "true" : undefined} onClick={() => setSelected(item.id)}>
                    {item.published?.title ?? item.draft?.title}
                  </button>
                  <p className="text-sm text-slate-700">
                    {item.archived ? "Archived" : item.published ? `Published version ${item.published.version}` : "Draft"}
                    {item.published && item.draft ? ` · Version ${item.draft.version} draft` : ""}
                  </p>
                </li>
              ))}
            </ul>
          </section>
          <div className="space-y-4">
            {editor?.published && (
              <section className={`${dashboardPanel} space-y-3`}>
                <h2 className="break-words text-xl font-semibold">{editor.published.title}</h2>
                <p>Version {editor.published.version} · {editor.published.questionCount} questions · {editor.published.passPercent}% to pass</p>
                <div className="flex flex-wrap items-center gap-4">
                  {!editor.draft && (
                    <button className={buttonClass} type="button" disabled={busy} onClick={() =>
                      void change(`${path}/${editor.id}/version`, {}, "New version draft created.")
                    }>Create new version</button>
                  )}
                  {!editor.archived && (
                    <button className={linkClass} type="button" disabled={busy} onClick={() =>
                      void change(`${path}/${editor.id}/archive`, {}, "Assessment archived.")
                    }>Archive assessment</button>
                  )}
                </div>
              </section>
            )}
            {(!editor || editor.draft) && (
              <AssessmentEditor key={editor?.draft ? `${editor.id}-${editor.draft.version}-${editor.draft.revision}` : "new"}
                saved={editor?.draft} coaching={!!bank.coachingCategory} certified={bank.certified}
                busy={busy} onSave={save} onPublish={editor?.draft ? publish : undefined} />
            )}
          </div>
        </div>
      )}
    </DashboardShell>
  );
}
