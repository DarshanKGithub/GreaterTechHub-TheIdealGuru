"use client";

import { jobApplicationTransitions, jobPackageOptions, type JobPackage, type StaffJobApplication } from "@tig/contracts";
import Link from "@/components/site-link";
import { useCallback, useState } from "react";
import { AccountShell, buttonClass, fieldClass, linkClass, Notice } from "@/components/account-ui";
import { formValues, useAccountAction, useAccountData } from "@/lib/account-workflow";
import { accountGet, accountMutation, accountPdf } from "@/lib/auth-api";
import { JobTimeline, jobPanel, jobStatus, packageTerms } from "./ui";

const admin = "/admin/job-applications";

export function ManageJobApplications() {
  const { data, refresh, error } = useAccountData(useCallback(async () => {
    const [packages, applications] = await Promise.all([
      accountGet<JobPackage[]>(`${admin}/packages`), accountGet<StaffJobApplication[]>(`${admin}/requests`),
    ]);
    return { packages, applications };
  }, []));
  const { busy, notice, run } = useAccountAction(refresh);
  const [option, setOption] = useState("");
  return <AccountShell title="Manage job applications" wide>
    <Link className={linkClass} href="/admin">Admin dashboard</Link>
    {error && <Notice message={error} error />}
    {notice && <Notice {...notice} />}
    {!data && !error && <p role="status">Loading job application services…</p>}
    {data && <div className="grid items-start gap-4 lg:grid-cols-2">
      <section className={jobPanel}>
        <h2 className="text-lg font-semibold">Packages</h2>
        <form className="space-y-3" onSubmit={(event) => {
          const { validityDays, ...input } = formValues(event);
          void run(async () => {
            await accountMutation(`${admin}/packages`, {
              ...input, validityDays: option === "unlimited" ? Number(validityDays) : undefined,
            });
            setOption("");
          }, "Draft package created.", event.currentTarget);
        }}>
          <label className="block">Package option<select name="option" className={fieldClass} value={option}
            onChange={(event) => setOption(event.target.value)} required>
            <option value="">Choose a package option</option>
            {Object.entries(jobPackageOptions).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}
          </select></label>
          <label className="block">Package title<input name="title" className={fieldClass} maxLength={160} required /></label>
          <label className="block">Description<textarea name="description" className={fieldClass} maxLength={2500} required /></label>
          {option === "unlimited" && <label className="block">Validity after payment (days)
            <input name="validityDays" type="number" className={fieldClass} min={1} max={3650} required />
          </label>}
          <button className={buttonClass} type="submit" disabled={busy}>Create draft package</button>
        </form>
        {data.packages.length === 0 && <p>No packages yet.</p>}
        <ul className="space-y-3">{data.packages.map((offer) => <li className="space-y-2 border-t border-slate-200 pt-3" key={offer.id}>
          <h3 className="font-semibold">{offer.title}</h3>
          <p>{packageTerms(offer)} · {offer.status}</p>
          {offer.status === "published" ? <button className={linkClass} type="button" disabled={busy} onClick={() => void run(
            () => accountMutation(`${admin}/packages/${offer.id}`, { status: "archived" }, "PATCH"), "Package archived.",
          )}>Archive {offer.title}</button> : <button className={linkClass} type="button" disabled={busy} onClick={() => void run(
            () => accountMutation(`${admin}/packages/${offer.id}`, { status: "published" }, "PATCH"), "Package published.",
          )}>Publish {offer.title}</button>}
        </li>)}</ul>
      </section>
      <section className={jobPanel}>
        <h2 className="text-lg font-semibold">Application queue</h2>
        {data.applications.length === 0 && <p>No applications yet.</p>}
        <ul className="space-y-3">{data.applications.map((application) => <li className="border-t border-slate-200 pt-3" key={application.id}>
          <Link className={linkClass} href={`${admin}/requests/${application.id}`}>{application.company} · {application.role}</Link>
          <p>{application.applicantName} · {jobStatus[application.status]}</p>
        </li>)}</ul>
      </section>
    </div>}
  </AccountShell>;
}

export function ManageJobApplication({ id }: { id: string }) {
  const path = `${admin}/requests/${id}`;
  const { data, refresh, error } = useAccountData(useCallback(() => accountGet<StaffJobApplication>(path), [path]));
  const { busy, notice, run } = useAccountAction(refresh);
  const next = data ? jobApplicationTransitions[data.status].filter((value) => value !== "sent" || data.consentActive) : [];
  return <AccountShell title={data ? `${data.company} · ${data.role}` : "Manage job application"}>
    <Link className={linkClass} href={admin}>Manage job applications</Link>
    {error && <Notice message={error} error />}
    {notice && <Notice {...notice} />}
    {!data && !error && <p role="status">Loading application…</p>}
    {data && <>
      <section className={jobPanel}>
        <h2 className="font-semibold">{data.applicantName}</h2>
        <p className="break-words">{data.applicantEmail}</p>
        <p>{jobStatus[data.status]}</p>
        <p>Submitted resume · {data.resumeTitle}</p>
        {data.consentActive ? <button className={linkClass} type="button" disabled={busy} onClick={() => void run(async () => {
          const file = await accountPdf(`${path}/resume/pdf`);
          const url = URL.createObjectURL(file);
          const download = document.createElement("a");
          download.href = url;
          download.download = "submitted-resume.pdf";
          download.click();
          window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        })}>Download consented resume</button> : <p>Resume sharing has ended.</p>}
      </section>
      {next.length > 0 && <form className={jobPanel} onSubmit={(event) => {
        const { status, note } = formValues(event);
        void run(() => accountMutation(path, { status, note: String(note).trim() || undefined }, "PATCH"),
          "Application status updated.", event.currentTarget);
      }}>
        <h2 className="font-semibold">Update status</h2>
        <label className="block">Next status<select key={data.status} name="status" className={fieldClass} defaultValue="" required>
          <option value="">Choose the next status</option>
          {next.map((status) => <option key={status} value={status}>{jobStatus[status]}</option>)}
        </select></label>
        <label className="block">Note visible to the applicant<textarea name="note" className={fieldClass} maxLength={1000} /></label>
        {next.includes("sent") && <p>Choose “Sent to company” after you forward the authorized resume to this company for this role.</p>}
        <button className={buttonClass} type="submit" disabled={busy}>Save status</button>
      </form>}
      <JobTimeline application={data} />
    </>}
  </AccountShell>;
}
