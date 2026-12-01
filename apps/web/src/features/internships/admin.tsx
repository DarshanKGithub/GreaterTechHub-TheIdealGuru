"use client";

import { internshipOptions, type InternshipListing, type InternshipProgress, type StaffInternshipApplication } from "@tig/contracts";
import Link from "@/components/site-link";
import { useCallback, useState } from "react";
import { AccountShell, buttonClass, fieldClass, linkClass, Notice } from "@/components/account-ui";
import { accountGet, accountMutation } from "@/lib/auth-api";
import { Attendance, internshipDeadline, internshipPanel, internshipStatus, optionLabel, Placement,
  useInternshipAction, useInternshipData, values } from "./ui";

const root = "/admin/internships";

export function AdminInternships() {
  const path = `${root}/listings`;
  const { data, refresh, error } = useInternshipData(useCallback(() => accountGet<InternshipListing[]>(path), [path]));
  const { busy, notice, run } = useInternshipAction(refresh);
  return <AccountShell title="Manage internships" wide>
    <Link className={linkClass} href="/admin">Admin dashboard</Link>
    {error && <Notice message={error} error />}
    {notice && <Notice {...notice} />}
    {!data && !error && <p role="status">Loading internship listings…</p>}
    {data && <>
      <form className={internshipPanel} onSubmit={(event) => {
        const input = values(event);
        void run(() => accountMutation(path, { ...input, deadline: new Date(String(input.deadline)).toISOString() }),
          "Draft listing created.", event.currentTarget);
      }}>
        <h2 className="text-lg font-semibold">Create an internship listing</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">Internship title<input name="title" className={fieldClass} required maxLength={160} /></label>
          <label className="block">Host organization<input name="organization" className={fieldClass} required maxLength={160} /></label>
          <label className="block">Internship option<select name="option" className={fieldClass} defaultValue="" required>
            <option value="">Choose a host and duration</option>
            {Object.keys(internshipOptions).map((key) => <option key={key} value={key}>{optionLabel(key as keyof typeof internshipOptions)}</option>)}
          </select></label>
          <label className="block">Deadline (your local time)<input type="datetime-local" name="deadline" className={fieldClass} required /></label>
        </div>
        <label className="block">Description<textarea name="description" className={fieldClass} required maxLength={2500} /></label>
        <label className="block">Eligibility criteria<textarea name="eligibility" className={fieldClass} required maxLength={1200} /></label>
        <button className={buttonClass} type="submit" disabled={busy}>Create draft listing</button>
      </form>
      {data.length === 0 && <p>No internship listings yet.</p>}
      <ul className="space-y-3">{data.map((listing) => <li key={listing.id} className={internshipPanel}>
        <Link className={linkClass} href={`${root}/${listing.id}`}>{listing.title}</Link>
        <p>{listing.organization} · {listing.status} · {optionLabel(listing.option)}</p>
      </li>)}</ul>
    </>}
  </AccountShell>;
}

export function AdminInternshipListing({ id }: { id: string }) {
  const path = `${root}/listings/${id}`;
  const { data, refresh, error } = useInternshipData(useCallback(async () => {
    const [listing, applications] = await Promise.all([
      accountGet<InternshipListing>(path), accountGet<StaffInternshipApplication[]>(`${path}/applications`),
    ]);
    return { listing, applications };
  }, [path]));
  const { busy, notice, run } = useInternshipAction(refresh);
  const listing = data?.listing;
  return <AccountShell title={listing?.title ?? "Manage internship listing"} wide>
    <Link className={linkClass} href={root}>Manage internships</Link>
    {error && <Notice message={error} error />}
    {notice && <Notice {...notice} />}
    {!data && !error && <p role="status">Loading internship listing…</p>}
    {listing && <>
      <section className={internshipPanel}>
        <p>{listing.organization} · {listing.status} · {optionLabel(listing.option)}</p>
        <p>Application deadline · {internshipDeadline(listing.deadline)}</p>
        <p className="break-words whitespace-pre-wrap">{listing.eligibility}</p>
        <div className="flex flex-wrap items-center gap-4">
          {!listing.verified && <button type="button" className={buttonClass} disabled={busy}
            onClick={() => void run(() => accountMutation(`${path}/verify`, {}), "Listing verified.")}>Mark host and listing verified</button>}
          {listing.status === "published" ? <button type="button" className={linkClass} disabled={busy}
            onClick={() => void run(() => accountMutation(path, { status: "archived" }, "PATCH"), "Listing archived.")}>Archive listing</button>
            : <button type="button" className={buttonClass} disabled={busy || !listing.verified}
              onClick={() => void run(() => accountMutation(path, { status: "published" }, "PATCH"), "Listing published.")}>Publish listing</button>}
        </div>
      </section>
      <section className={internshipPanel}>
        <h2 className="text-lg font-semibold">Applications</h2>
        {data.applications.length === 0 && <p>No applications yet.</p>}
        <ul className="space-y-3">{data.applications.map((item) => <li className="border-t border-slate-200 pt-3" key={item.id}>
          <Link className={linkClass} href={`${root}/applications/${item.id}`}>{item.applicantName}</Link>
          <p className="break-words">{item.applicantEmail} · {internshipStatus[item.status]}</p>
        </li>)}</ul>
      </section>
    </>}
  </AccountShell>;
}

function ManageProgress({ id, active, completed }: { id: string; active: boolean; completed: () => Promise<void> }) {
  const path = `${root}/applications/${id}`;
  const { data, refresh, error } = useInternshipData(useCallback(() => accountGet<InternshipProgress>(`${path}/progress`), [path]));
  const { busy, notice, run } = useInternshipAction(refresh);
  return <>
    {error && <Notice message={error} error />}
    {notice && <Notice {...notice} />}
    {!data && !error && <p role="status">Loading attendance and assignments…</p>}
    {data && <>
      <Attendance progress={data}>
        {active && <form className="space-y-3" onSubmit={(event) => {
          const input = values(event);
          void run(() => accountMutation(`${path}/attendance`, input, "PUT"), "Attendance saved.", event.currentTarget);
        }}>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">Attendance date<input name="day" type="date" className={fieldClass} required /></label>
            <label className="block">Attendance status<select name="status" className={fieldClass}>
              <option value="present">Present</option><option value="absent">Absent</option><option value="excused">Excused</option>
            </select></label>
          </div>
          <button type="submit" className={buttonClass} disabled={busy}>Save attendance</button>
        </form>}
      </Attendance>
      <section className={internshipPanel}>
        <h2 className="text-lg font-semibold">Assignments</h2>
        {active && <form className="space-y-3" onSubmit={(event) => {
          const input = values(event);
          void run(() => accountMutation(`${path}/assignments`, input), "Assignment added.", event.currentTarget);
        }}>
          <label className="block">Assignment title<input name="title" className={fieldClass} maxLength={160} required /></label>
          <label className="block">Assignment instructions<textarea name="instructions" className={fieldClass} maxLength={1500} required /></label>
          <button type="submit" className={buttonClass} disabled={busy}>Add assignment</button>
        </form>}
        {data.assignments.length === 0 && <p>No assignments yet.</p>}
        {data.assignments.map((assignment) => <article key={assignment.id} className="space-y-2 border-t border-slate-200 pt-3">
          <h3 className="font-semibold">{assignment.title}</h3>
          <p className="whitespace-pre-wrap break-words">{assignment.instructions}</p>
          {assignment.submission && <p className="whitespace-pre-wrap break-words">Submission · {assignment.submission}</p>}
          {assignment.reviewed ? <p>Accepted</p> : !assignment.submission && <p>Awaiting submission</p>}
          {active && assignment.submission && !assignment.reviewed && <button type="button" className={linkClass} disabled={busy}
            onClick={() => void run(() => accountMutation(`${path}/assignments/${assignment.id}/accept`, {}), "Assignment accepted.")}>
            Accept submission
          </button>}
        </article>)}
      </section>
      {active && <div className={internshipPanel}>
        <p>Complete the placement dates, record attendance, and accept assigned work before closing the internship.</p>
        <button type="button" className={buttonClass} disabled={busy} onClick={() => void run(async () => {
          await accountMutation(`${path}/complete`, {});
          await completed();
        }, "Internship marked complete.")}>Mark internship complete</button>
      </div>}
    </>}
  </>;
}

export function AdminInternshipApplication({ id }: { id: string }) {
  const path = `${root}/applications/${id}`;
  const { data, refresh, error } = useInternshipData(useCallback(() => accountGet<StaffInternshipApplication>(path), [path]));
  const { busy, notice, run } = useInternshipAction(refresh);
  const [confirm, setConfirm] = useState(false);
  return <AccountShell title="Manage internship application" wide>
    <Link className={linkClass} href={data ? `${root}/${data.listingId}` : root}>Back to internship listings</Link>
    {error && <Notice message={error} error />}
    {notice && <Notice {...notice} />}
    {!data && !error && <p role="status">Loading application…</p>}
    {data && <>
      <section className={internshipPanel}>
        <h2 className="text-lg font-semibold">{data.applicantName}</h2>
        <p className="break-words">{data.applicantEmail}</p>
        <p>{data.title} · {internshipStatus[data.status]}</p>
        <p className="whitespace-pre-wrap break-words">{data.statement}</p>
        {data.status === "submitted" && <div className="flex flex-wrap gap-4">
          <button className={buttonClass} disabled={busy} type="button"
            onClick={() => void run(() => accountMutation(path, { status: "approved" }, "PATCH"), "Application approved.")}>Approve application</button>
          <button className={linkClass} disabled={busy} type="button"
            onClick={() => void run(() => accountMutation(path, { status: "rejected" }, "PATCH"), "Application declined.")}>Decline application</button>
        </div>}
      </section>
      {data.status === "active" && !data.placement && <form className={internshipPanel} onSubmit={(event) => {
        const input = values(event);
        void run(() => accountMutation(`${path}/placement`, input), "Placement assigned.");
      }}>
        <h2 className="text-lg font-semibold">Assign a placement</h2>
        <label className="block">Placement start date<input type="date" name="startsOn" className={fieldClass} required /></label>
        <label className="block">Mentor<input name="mentor" className={fieldClass} maxLength={160} required /></label>
        <label className="block">Private placement instructions<textarea name="instructions" className={fieldClass} maxLength={1500} required /></label>
        <button type="submit" className={buttonClass} disabled={busy}>Assign placement</button>
      </form>}
      {data.placement && <><Placement placement={data.placement} /><ManageProgress id={id} active={data.status === "active"} completed={refresh} /></>}
      {["submitted", "approved", "active"].includes(data.status) && (confirm ? <div className={internshipPanel}>
        <p>Confirm withdrawal. A captured payment goes to refund review.</p>
        <div className="flex flex-wrap gap-4">
          <button className={buttonClass} type="button" disabled={busy} onClick={() => void run(async () => {
            await accountMutation(`${path}/withdraw`, {});
            setConfirm(false);
          }, "Application withdrawn.")}>Confirm withdrawal</button>
          <button className={linkClass} type="button" onClick={() => setConfirm(false)}>Keep application</button>
        </div>
      </div> : <button className={linkClass} type="button" onClick={() => setConfirm(true)}>Withdraw application</button>)}
    </>}
  </AccountShell>;
}
