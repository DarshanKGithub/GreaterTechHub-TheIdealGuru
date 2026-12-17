"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { buttonClass, fieldClass } from "@/components/account-ui";
import { DashboardShell, dashboardPanel } from "@/components/dashboard-ui";
import { WorkspaceState } from "@/components/workspace-state";
import { accountFile, accountGet, ApiRequestError, errorMessage } from "@/lib/auth-api";

const spreadsheetType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
type StudentRegistration = {
  registrationId: string; programName: string; studentName: string; classCourse: string; institution: string;
  phone: string; email: string | null; guardianName: string | null; guardianPhone: string | null;
  city: string | null; consent: boolean; createdAt: string;
};
const columns: { key: keyof StudentRegistration; label: string }[] = [
  { key: "registrationId", label: "Registration ID" }, { key: "programName", label: "Program" },
  { key: "studentName", label: "Student" }, { key: "classCourse", label: "Class/course" },
  { key: "institution", label: "School/college" }, { key: "phone", label: "Phone" },
  { key: "email", label: "Email" }, { key: "guardianName", label: "Parent/guardian" },
  { key: "guardianPhone", label: "Guardian phone" }, { key: "city", label: "City" },
  { key: "consent", label: "Consent" }, { key: "createdAt", label: "Registered" },
];

export function AdminStudentRegistrations() {
  const router = useRouter();
  const [summary, setSummary] = useState<{ count: number }>();
  const [rows, setRows] = useState<StudentRegistration[]>([]);
  const [total, setTotal] = useState(0);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");
  const [forbidden, setForbidden] = useState(false);
  const [downloading, setDownloading] = useState<"xlsx" | "pdf" | "">("");

  useEffect(() => {
    let active = true;
    accountGet<{ count: number }>("/admin/student-registrations")
      .then((value) => { if (active) setSummary(value); })
      .catch((cause: unknown) => {
        if (!active) return;
        if (cause instanceof ApiRequestError && cause.status === 401) router.replace("/login");
        else if (cause instanceof ApiRequestError && cause.status === 403) setForbidden(true);
        else setError(errorMessage(cause));
      });
    return () => { active = false; };
  }, [router]);

  const loadRows = useCallback(() => {
    let active = true;
    const params = new URLSearchParams({ page: String(page), pageSize: "50", ...(search && { q: search }) });
    accountGet<{ records: StudentRegistration[]; total: number }>(`/admin/student-registrations/records?${params}`)
      .then((result) => { if (active) { setRows(result.records); setTotal(result.total); } })
      .catch((cause: unknown) => {
        if (!active) return;
        if (cause instanceof ApiRequestError && cause.status === 401) router.replace("/login");
        else if (cause instanceof ApiRequestError && cause.status === 403) setForbidden(true);
        else setError(errorMessage(cause));
      });
    return () => { active = false; };
  }, [page, router, search]);

  useEffect(() => loadRows(), [loadRows]);

  async function download(format: "xlsx" | "pdf") {
    setDownloading(format);
    setError("");
    try {
      const file = await accountFile(`/admin/student-registrations/export.${format}`,
        format === "xlsx" ? [spreadsheetType] : ["application/pdf"]);
      const url = URL.createObjectURL(file);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `student-registrations-${new Date().toISOString().slice(0, 10)}.${format}`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setDownloading("");
    }
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setSearch(query.trim());
  }

  const pageCount = Math.max(1, Math.ceil(total / 50));
  return <DashboardShell title="Student registrations" compactHeading>
    {forbidden ? <WorkspaceState title="Access denied" description="Only administrators can view and export student registration details." />
      : error && !summary ? <WorkspaceState title="Registrations couldn’t load" description={error} onRetry={() => window.location.reload()} />
        : <>
          <section className={dashboardPanel}>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div><h2 className="text-xl font-semibold">Program registration list</h2>
                <p className="mt-2 text-slate-600">{summary === undefined ? "Loading registration count…" : `${summary.count.toLocaleString("en-IN")} student registration${summary.count === 1 ? "" : "s"} saved in the database.`}</p>
                <p className="mt-1 text-sm text-slate-600">New submissions appear here automatically.</p></div>
              <div className="flex flex-wrap gap-2">
                <button className={buttonClass} type="button" onClick={() => void download("xlsx")} disabled={Boolean(downloading) || !summary?.count}>{downloading === "xlsx" ? "Preparing Excel…" : "Export Excel"}</button>
                <button className={buttonClass} type="button" onClick={() => void download("pdf")} disabled={Boolean(downloading) || !summary?.count}>{downloading === "pdf" ? "Preparing PDF…" : "Export PDF"}</button>
              </div>
            </div>
            <form className="mt-5 flex flex-wrap items-end gap-3" onSubmit={submitSearch}>
              <label className="min-w-64 flex-1 text-sm font-medium">Search students, programs, schools, or phone
                <input className={fieldClass} value={query} onChange={(event) => setQuery(event.target.value)} maxLength={120} />
              </label>
              <button className={buttonClass} type="submit">Search</button>
            </form>
            {error && <p className="mt-3 text-sm text-rose-800" role="alert">{error}</p>}
          </section>
          <section className={`${dashboardPanel} mt-5`} aria-label="Student registration records">
            <div className="overflow-x-auto">
              <table className="min-w-full border-collapse text-left text-sm">
                <thead><tr>{columns.map(({ key, label }) => <th key={key} className="whitespace-nowrap border-b border-slate-200 px-3 py-3 font-semibold">{label}</th>)}</tr></thead>
                <tbody>{rows.map((row) => <tr key={row.registrationId} className="align-top odd:bg-slate-50">
                  {columns.map(({ key }) => <td key={key} className="max-w-64 border-b border-slate-100 px-3 py-3">{key === "createdAt"
                    ? new Date(row.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })
                    : key === "consent" ? row.consent ? "Yes" : "No" : String(row[key] || "—")}</td>)}
                </tr>)}</tbody>
              </table>
              {rows.length === 0 && <p className="py-8 text-center text-slate-600">{search ? "No registrations match this search." : "No students have registered yet."}</p>}
            </div>
            {total > 0 && <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
              <p className="text-slate-600">Showing {((page - 1) * 50 + 1).toLocaleString("en-IN")}–{Math.min(page * 50, total).toLocaleString("en-IN")} of {total.toLocaleString("en-IN")}</p>
              <div className="flex gap-2"><button className={buttonClass} type="button" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</button>
                <span className="self-center">Page {page} of {pageCount}</span>
                <button className={buttonClass} type="button" disabled={page >= pageCount} onClick={() => setPage((value) => value + 1)}>Next</button></div>
            </div>}
          </section>
        </>}
  </DashboardShell>;
}
