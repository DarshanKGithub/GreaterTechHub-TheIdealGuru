"use client";

import type { AcademicProgram, InternshipReview, ProgramProgress } from "@tig/contracts";
import Link from "@/components/site-link";
import { useEffect, useState, type FormEvent } from "react";
import { buttonClass, fieldClass, linkClass, Notice } from "@/components/account-ui";
import { DashboardShell, dashboardPanel } from "@/components/dashboard-ui";
import { accountGet, accountMutation, errorMessage } from "@/lib/auth-api";
import { ProgramCalendar } from "./program-calendar";

type Roster = { courseTitle: string; program: AcademicProgram; reviews: InternshipReview[] };

export function AdminInternships({ courseId }: { courseId: string }) {
  const [roster, setRoster] = useState<Roster>();
  const [busy, setBusy] = useState<string>();
  const [notice, setNotice] = useState<{ message: string; error?: boolean }>();
  const path = `/admin/courses/${courseId}/internships`;

  useEffect(() => {
    let current = true;
    accountGet<Roster>(path).then((data) => { if (current) setRoster(data); })
      .catch((cause: unknown) => { if (current) setNotice({ message: errorMessage(cause), error: true }); });
    return () => { current = false; };
  }, [path]);

  async function review(event: FormEvent<HTMLFormElement>, enrollmentId: string) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const approve = submitter?.value === "approve";
    const note = String(new FormData(event.currentTarget).get("note") ?? "").trim();
    setBusy(enrollmentId);
    setNotice(undefined);
    try {
      const { internship } = await accountMutation<ProgramProgress>(`${path}/${enrollmentId}`, { approve, note: note || undefined }, "PATCH");
      if (internship) setRoster((current) => current && ({ ...current,
        reviews: current.reviews.map((row) => row.enrollmentId === enrollmentId ? { ...row, internship } : row),
      }));
      setNotice({ message: approve ? "Internship approved." : "Internship report returned with feedback." });
    } catch (cause) {
      setNotice({ message: errorMessage(cause), error: true });
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <DashboardShell title={roster ? `Internships for ${roster.courseTitle}` : "Program internships"} navigation={
      <Link className={linkClass} href="/admin/courses">Manage courses</Link>
    }>
      {notice && <Notice {...notice} />}
      {!roster && !notice && <p role="status">Loading internships…</p>}
      {roster && (
        <>
          <div className={dashboardPanel}><ProgramCalendar program={roster.program} /></div>
          {!roster.reviews.length && <p>No students have registered internship placements.</p>}
          <ul className="space-y-3">
            {roster.reviews.map(({ enrollmentId, studentName, internship }) => (
              <li key={enrollmentId} className={`${dashboardPanel} space-y-3`}>
                <h2 className="break-words text-lg font-semibold">{studentName}</h2>
                <p>{internship.organization} · {internship.role}</p>
                <p>{internship.status === "completed" ? "Completed" : internship.status === "submitted" ? "Awaiting review" : "In progress"}</p>
                {internship.summary && <p className="whitespace-pre-wrap break-words">{internship.summary}</p>}
                {internship.status === "submitted" && (
                  <form className="max-w-xl space-y-3" onSubmit={(event) => void review(event, enrollmentId)}>
                    <label className="block text-sm font-medium">Review feedback
                      <textarea className={fieldClass} name="note" rows={3} maxLength={1000} />
                    </label>
                    <div className="flex flex-wrap gap-4">
                      <button className={buttonClass} value="approve" disabled={!!busy}>Approve internship</button>
                      <button className={linkClass} value="return" disabled={!!busy}>Return report</button>
                    </div>
                  </form>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </DashboardShell>
  );
}
