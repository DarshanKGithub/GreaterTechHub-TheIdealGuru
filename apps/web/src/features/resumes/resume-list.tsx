"use client";

import { resumeTemplateNames, type Resume, type ResumeSummary } from "@tig/contracts";
import Link from "@/components/site-link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AccountShell, buttonClass, linkClass, Notice } from "@/components/account-ui";
import { accountGet, accountMutation, ApiRequestError, errorMessage } from "@/lib/auth-api";

export function ResumeList() {
  const router = useRouter();
  const [resumes, setResumes] = useState<ResumeSummary[]>();
  const [pending, setPending] = useState<string>();
  const [error, setError] = useState("");

  useEffect(() => {
    let mounted = true;
    accountGet<ResumeSummary[]>("/resumes")
      .then((records) => { if (mounted) setResumes(records); })
      .catch((cause: unknown) => {
        if (!mounted) return;
        if (cause instanceof ApiRequestError && cause.status === 401) router.replace("/login");
        else if (cause instanceof ApiRequestError && cause.code === "MEMBERSHIP_PAYMENT_REQUIRED") router.replace("/onboarding");
        else setError(errorMessage(cause));
      });
    return () => { mounted = false; };
  }, [router]);

  async function create(copy?: ResumeSummary) {
    setPending(copy?.id ?? "new");
    setError("");
    try {
      const title = copy ? `Copy of ${copy.title}`.slice(0, 100).replace(/[\uD800-\uDBFF]$/u, "").trimEnd() : "Untitled resume";
      const path = copy ? `/resumes/${copy.id}/duplicate` : "/resumes";
      const resume = await accountMutation<Resume>(path, { title });
      router.push(`/resumes/${resume.id}`);
    } catch (cause) {
      if (cause instanceof ApiRequestError && cause.code === "MEMBERSHIP_PAYMENT_REQUIRED") router.replace("/onboarding");
      else setError(errorMessage(cause));
      setPending(undefined);
    }
  }

  return (
    <AccountShell title="Resume builder">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {resumes && resumes.length > 0 && <Link href="/dashboard" className={linkClass}>Member dashboard</Link>}
        <button type="button" className={buttonClass} onClick={() => void create()} disabled={Boolean(pending)}>
          {pending === "new" ? "Creating…" : "New resume"}
        </button>
      </div>
      {error && <Notice message={error} error />}
      {!resumes && !error && <p role="status">Loading resumes…</p>}
      {resumes?.length === 0 && <p className="text-slate-600">Create and save your first resume to open the member dashboard.</p>}
      {resumes && (
        <ul className="space-y-3">
          {resumes.map((resume) => (
            <li className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4" key={resume.id}>
              <div className="min-w-0">
                <Link className={`${linkClass} break-words`} href={`/resumes/${resume.id}`}>{resume.title}</Link>
                <p className="mt-1 text-sm text-slate-600">
                  {resumeTemplateNames[resume.template]} · Updated{" "}
                  <time dateTime={resume.updatedAt}>{new Date(resume.updatedAt).toLocaleDateString()}</time>
                </p>
              </div>
              <button type="button" className={`${linkClass} min-h-11`} disabled={Boolean(pending)}
                aria-label={`Duplicate ${resume.title}`} onClick={() => void create(resume)}>
                {pending === resume.id ? "Copying…" : "Duplicate"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </AccountShell>
  );
}
