"use client";

import { resumeTemplates, resumeTemplateNames, type Resume, type ResumeSections, type ResumeTemplate } from "@tig/contracts";
import Link from "@/components/site-link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AccountShell, buttonClass, fieldClass, linkClass, Notice } from "@/components/account-ui";
import { accountGet, accountMutation, accountPdf, ApiRequestError, errorMessage } from "@/lib/auth-api";
import { ResumeFields, sections, type Section } from "./resume-fields";
import { ResumePreview } from "./resume-preview";

export function ResumeEditor({ id }: { id: string }) {
  const router = useRouter();
  const path = `/resumes/${encodeURIComponent(id)}`;
  const [resume, setResume] = useState<Resume>();
  const [section, setSection] = useState<Section>("personal");
  const [mobilePreview, setMobilePreview] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [pending, setPending] = useState<"save" | "download" | "delete" | "reload">();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [notice, setNotice] = useState<{ message: string; error?: boolean }>();

  const handleError = useCallback((cause: unknown) => {
    if (cause instanceof ApiRequestError && cause.status === 401) {
      router.replace("/login");
      return;
    }
    if (cause instanceof ApiRequestError && cause.code === "MEMBERSHIP_PAYMENT_REQUIRED") {
      router.replace("/onboarding");
      return;
    }
    if (cause instanceof ApiRequestError && cause.code === "RESUME_CHANGED") setConflict(true);
    setNotice({ message: errorMessage(cause), error: true });
  }, [router]);

  useEffect(() => {
    let mounted = true;
    accountGet<Resume>(path).then((record) => { if (mounted) setResume(record); })
      .catch((cause: unknown) => { if (mounted) handleError(cause); });
    return () => { mounted = false; };
  }, [path, handleError]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function change(values: Partial<Pick<Resume, "title" | "template" | "sections">>) {
    setResume((current) => current && { ...current, ...values });
    setDirty(true);
  }

  function changeSection<K extends Section>(section: K, sectionValue: ResumeSections[K]) {
    if (resume) change({ sections: { ...resume.sections, [section]: sectionValue } });
  }

  async function saveDraft(draft: Resume) {
    const { title, template, sections, revision } = draft;
    const saved = await accountMutation<Resume>(path, { title, template, sections, revision }, "PATCH");
    setResume(saved);
    setDirty(false);
    setConflict(false);
    return saved;
  }

  async function run(action: NonNullable<typeof pending>) {
    if (!resume || pending) return;
    setPending(action);
    setNotice(undefined);
    try {
      if (action === "save") {
        await saveDraft(resume);
        setNotice({ message: "Resume saved." });
      } else if (action === "download") {
        const saved = dirty ? await saveDraft(resume) : resume;
        const file = await accountPdf(`${path}/pdf?revision=${saved.revision}`);
        const url = URL.createObjectURL(file);
        const link = document.createElement("a");
        link.href = url;
        link.download = `${saved.title.replace(/[^\p{L}\p{N} _-]+/gu, "").trim() || "resume"}.pdf`;
        document.body.append(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      } else if (action === "delete") {
        await accountMutation(path, {}, "DELETE");
        setDirty(false);
        router.replace("/resumes");
      } else {
        setResume(await accountGet<Resume>(path));
        setDirty(false);
        setConflict(false);
      }
    } catch (cause) {
      handleError(cause);
    } finally {
      setPending(undefined);
    }
  }

  return (
    <AccountShell title="Edit resume" wide>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Link className={linkClass} href="/resumes" onNavigate={(event) => {
          if (dirty && !window.confirm("Leave this resume without saving your changes?")) event.preventDefault();
        }}>My resumes</Link>
        {resume && (
          <div className="flex flex-wrap items-center gap-3">
            {dirty && <span className="text-sm text-slate-600">Unsaved changes</span>}
            <button className={linkClass} type="button" disabled={Boolean(pending) || conflict || !dirty}
              onClick={() => void run("save")}>{pending === "save" ? "Saving…" : "Save changes"}</button>
            <button className={buttonClass} type="button" disabled={Boolean(pending) || conflict}
              onClick={() => void run("download")}>{pending === "download" ? "Preparing PDF…" : "Download PDF"}</button>
            {resume.revision > 0 && (
              <Link className={linkClass} href="/dashboard" onNavigate={(event) => {
                if (dirty && !window.confirm("Leave this resume without saving your changes?")) event.preventDefault();
              }}>Open member dashboard</Link>
            )}
          </div>
        )}
      </div>
      {notice && <Notice {...notice} />}
      {resume?.revision === 0 && <p>Save your resume to continue to the member dashboard.</p>}
      {conflict && <button type="button" className={linkClass} disabled={Boolean(pending)}
        onClick={() => void run("reload")}>Discard local changes and reload saved resume</button>}
      {!resume && !notice && <p role="status">Loading resume…</p>}
      {resume && (
        <>
          <div className="flex gap-4 text-sm lg:hidden">
            <button type="button" className={linkClass} aria-pressed={!mobilePreview} onClick={() => setMobilePreview(false)}>Editor</button>
            <button type="button" className={linkClass} aria-pressed={mobilePreview} onClick={() => setMobilePreview(true)}>Preview</button>
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <fieldset disabled={Boolean(pending)} className={`min-w-0 space-y-4 ${mobilePreview ? "hidden lg:block" : ""}`} aria-label="Resume editor">
              <label className="block text-sm font-medium">Resume title
                <input className={fieldClass} maxLength={100} value={resume.title}
                  onChange={(event) => change({ title: event.target.value })} />
              </label>
              <label className="block text-sm font-medium">Template
                <select className={fieldClass} value={resume.template}
                  onChange={(event) => change({ template: event.target.value as ResumeTemplate })}>
                  {resumeTemplates.map((template) => <option key={template} value={template}>{resumeTemplateNames[template]}</option>)}
                </select>
              </label>
              <nav aria-label="Resume sections" className="flex flex-wrap gap-2 border-y border-slate-200 py-3">
                {sections.map(([key, label]) => (
                  <button key={key} type="button" aria-pressed={section === key} onClick={() => setSection(key)}
                    className={`rounded-md border px-2.5 py-1.5 text-sm ${section === key
                      ? "border-brand-700 bg-brand-700 text-white" : "border-slate-200 hover:bg-slate-50"}`}>{label}</button>
                ))}
              </nav>
              <ResumeFields section={section} values={resume.sections} onChange={changeSection} />
            </fieldset>
            <div className={`min-w-0 space-y-2 ${mobilePreview ? "" : "hidden lg:block"}`}>
              <p className="text-sm font-semibold text-slate-600">Live preview</p>
              <ResumePreview draft={resume} />
            </div>
          </div>
          <div className="space-y-2 border-t border-slate-200 pt-4">
            {confirmDelete ? (
              <>
                <p className="text-sm">Permanently delete this resume?</p>
                <div className="flex flex-wrap items-center gap-4">
                  <button type="button" className="rounded-lg bg-rose-700 px-4 py-2 text-sm font-semibold text-white"
                    disabled={Boolean(pending)} onClick={() => void run("delete")}>Confirm deletion</button>
                  <button type="button" className={linkClass} disabled={Boolean(pending)}
                    onClick={() => setConfirmDelete(false)}>Cancel</button>
                </div>
              </>
            ) : (
              <button type="button" className="text-sm font-semibold text-rose-700 underline underline-offset-4"
                disabled={Boolean(pending)} onClick={() => setConfirmDelete(true)}>Delete resume</button>
            )}
          </div>
        </>
      )}
    </AccountShell>
  );
}
