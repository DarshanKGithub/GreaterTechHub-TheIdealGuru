"use client";

import { studyAbroadMilestones, type StudyAbroadManager, type StudyAbroadStaffCase, type StudyService } from "@tig/contracts";
import Link from "@/components/site-link";
import { useCallback } from "react";
import { AccountShell, buttonClass, fieldClass, linkClass, Notice } from "@/components/account-ui";
import { formValues, useAccountAction, useAccountData } from "@/lib/account-workflow";
import { accountGet, accountMutation } from "@/lib/auth-api";
import { studyCaseLabels, StudyChecklist, studyEventLabels, studyPanel, studyPaths, StudyStatus, StudyTimeline } from "./ui";
type StaffProps = { admin?: boolean; service?: StudyService };

const milestoneActions = {
  preparing_documents: "Prepare documents", ready_to_apply: "Mark ready to apply", submitted: "Record application submission",
  decision_recorded: "Record university decision", completed: "Mark case complete",
};

export function StudyAbroadCaseQueue({ admin = false, service = "study-abroad" }: StaffProps) {
  const { studyAdmin, studyStaff, name } = studyPaths(service);
  const { data, error } = useAccountData(useCallback(() => accountGet<StudyAbroadStaffCase[]>(`/staff/${service}/cases`), [service]));
  const path = admin ? `${studyAdmin}/cases` : studyStaff;
  return <AccountShell title={`${admin ? "Review" : "Assigned"} ${name} cases`} wide>
    <Link className={linkClass} href={admin ? studyAdmin : "/dashboard"}>{admin ? `Manage ${name}` : "Member dashboard"}</Link>
    {error && <Notice message={error} error />}
    {!data && !error && <p role="status">Loading cases…</p>}
    {data?.length === 0 && <p>No {name.toLowerCase()} cases to review.</p>}
    <ul className="space-y-3">{data?.map((record) => <li key={record.id} className={studyPanel}>
      <Link className={linkClass} href={`${path}/${record.id}`}>{record.studentName} · {record.university} · {record.program}</Link>
      <p>{studyCaseLabels[record.status]}{record.manager && ` · ${record.manager.name}`}</p>
    </li>)}</ul>
  </AccountShell>;
}

export function ManageStudyAbroadCase({ id, admin = false, service = "study-abroad" }: StaffProps & { id: string }) {
  const { studyAdmin, studyStaff, name, india } = studyPaths(service);
  const path = `${studyStaff}/cases/${id}`;
  const { data, error, refresh } = useAccountData(useCallback(async () => {
    const [record, managers] = await Promise.all([
      accountGet<StudyAbroadStaffCase>(path),
      admin ? accountGet<StudyAbroadManager[]>(`${studyAdmin}/managers`) : Promise.resolve([]),
    ]);
    return { record, managers };
  }, [path, admin, studyAdmin]));
  const { busy, notice, run } = useAccountAction(refresh);
  const record = data?.record;
  const next = record && studyAbroadMilestones[studyAbroadMilestones.indexOf(record.milestone) + 1];
  return <AccountShell title={`Manage ${name} case`} wide>
    <Link className={linkClass} href={admin ? `${studyAdmin}/cases` : studyStaff}>Back to {name} cases</Link>
    {error && <Notice message={error} error />}
    {notice && <Notice {...notice} />}
    {!data && !error && <p role="status">Loading admission case…</p>}
    {data && record && <>
      <section className={studyPanel}>
        <h2 className="text-lg font-semibold">{record.studentName} · {record.university}</h2>
        <p className="break-words">{record.studentEmail}</p>
      </section>
      <StudyStatus record={record} service={service} />
      {admin && record.status === "active" && <form className={studyPanel} onSubmit={(event) => {
        const input = formValues(event);
        void run(() => accountMutation(`${studyAdmin}/cases/${id}/manager`, input), "Case manager assigned.");
      }}>
        <label className="block">Case manager<select key={record.manager?.id ?? "unassigned"} name="managerId" className={fieldClass}
          defaultValue={record.manager?.id ?? ""} required>
          <option value="">Choose a case manager</option>
          {data.managers.map((person) => <option key={person.id} value={person.id}>{person.name} · {person.email}</option>)}
        </select></label>
        {data.managers.length ? <button className={buttonClass} type="submit" disabled={busy}>Assign case manager</button>
          : <p>Case managers must have the counsellor role.</p>}
      </form>}
      <StudyChecklist record={record} actions={(item) => record.canUpdateChecklist && item.status === "ready" &&
        <form className="space-y-2" onSubmit={(event) => {
          const { status, note } = formValues(event);
          void run(() => accountMutation(`${path}/checklist/${item.id}`, {
            status, note: String(note).trim() || undefined,
          }, "PATCH"), "Checklist review saved.");
        }}>
          <label className="block">Review {item.label}<select name="status" className={fieldClass} defaultValue="" required>
            <option value="">Choose a decision</option><option value="accepted">Accept</option><option value="changes_requested">Request changes</option>
          </select></label>
          <label className="block">Review note for {item.label}<input name="note" className={fieldClass} maxLength={1000} /></label>
          <button className={buttonClass} type="submit" disabled={busy}>Save review for {item.label}</button>
        </form>} />
      {record.status === "active" && (record.manager || (india && admin)) && next && <form className={studyPanel} onSubmit={(event) => {
        const { note } = formValues(event);
        void run(() => accountMutation(`${path}/milestone`, {
          milestone: next, note: String(note).trim() || undefined,
        }, "PATCH"), "Milestone recorded.", event.currentTarget);
      }}>
        <h2 className="text-lg font-semibold">Next milestone</h2>
        <p>{india && next === "decision_recorded" ? "Admission decision" : studyEventLabels[next]}</p>
        <label className="block">{next === "decision_recorded" ? (india ? "Admission decision" : "University decision") : "Milestone note (optional)"}
          <textarea name="note" className={fieldClass} maxLength={1000} required={next === "decision_recorded"} />
        </label>
        <button className={buttonClass} type="submit" disabled={busy}>{india && next === "decision_recorded" ? "Record admission decision" : milestoneActions[next]}</button>
      </form>}
      <StudyTimeline record={record} service={service} />
    </>}
  </AccountShell>;
}
