"use client";

import type { ProgramProgress } from "@tig/contracts";
import Link from "@/components/site-link";
import { useEffect, useState, type FormEvent } from "react";
import { buttonClass, fieldClass, linkClass, Notice } from "@/components/account-ui";
import { dashboardPanel } from "@/components/dashboard-ui";
import { accountGet, accountMutation, errorMessage } from "@/lib/auth-api";
import { ProgramCalendar } from "./program-calendar";

export function ProgramProgressPanel({ enrollmentId }: { enrollmentId: string }) {
  const [data, setData] = useState<ProgramProgress>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const path = `/enrollments/${enrollmentId}/program`;

  useEffect(() => {
    let current = true;
    accountGet<ProgramProgress>(path).then((result) => { if (current) setData(result); })
      .catch((cause: unknown) => { if (current) setError(errorMessage(cause)); });
    return () => { current = false; };
  }, [path]);

  async function save(event: FormEvent<HTMLFormElement>, action: "placement" | "report") {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const input = Object.fromEntries(new FormData(event.currentTarget));
      setData(await accountMutation<ProgramProgress>(`${path}/${action}`, input));
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  const internship = data?.internship;
  return (
    <section className={`${dashboardPanel} space-y-4`} aria-labelledby="program-progress">
      <h2 id="program-progress" className="text-xl font-semibold">Program schedule and internship</h2>
      {error && <Notice error message={error} />}
      {!data && !error && <p role="status">Loading program progress…</p>}
      {data && (
        <>
          <ProgramCalendar program={data.program} />
          <p role="status">{data.examPassed ? "Previous-session requirement met for linked next sessions."
            : data.resultsReleased ? "A passing exam result is required for the internship and next session."
              : "Next-session eligibility is available after results are released."}</p>
          {data.examPassed && data.nextSessions.map((item) =>
            <Link key={item.id} className={linkClass} href={`/learning/${item.module}/${item.id}`}>Next session · {item.title}</Link>)}
          {internship && (
            <div className="space-y-2">
              <p className="font-semibold">{internship.organization} · {internship.role}</p>
              <p>{internship.status === "completed" ? "Internship completed" : internship.status === "submitted" ? "Report submitted for review" : "Internship in progress"}</p>
              {internship.reviewNote && <p className="whitespace-pre-wrap">Review feedback: {internship.reviewNote}</p>}
            </div>
          )}
          {data.canStartInternship && (
            <form className="max-w-lg space-y-3" onSubmit={(event) => void save(event, "placement")}>
              <label className="block text-sm font-medium">Internship organization
                <input className={fieldClass} name="organization" maxLength={160} required />
              </label>
              <label className="block text-sm font-medium">Internship role
                <input className={fieldClass} name="role" maxLength={140} required />
              </label>
              <button className={buttonClass} disabled={busy}>Register placement</button>
            </form>
          )}
          {data.canSubmitInternship && (
            <form className="max-w-lg space-y-3" onSubmit={(event) => void save(event, "report")}>
              <label className="block text-sm font-medium">Internship report
                <textarea className={fieldClass} name="summary" rows={4} minLength={10} maxLength={3000} defaultValue={internship?.summary} required />
              </label>
              <button className={buttonClass} disabled={busy}>Submit internship report</button>
            </form>
          )}
        </>
      )}
    </section>
  );
}
