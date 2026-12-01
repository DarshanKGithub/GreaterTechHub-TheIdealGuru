"use client";

import { internshipOptions, type InternshipApplication, type InternshipOption, type InternshipProgress } from "@tig/contracts";
import Link from "@/components/site-link";
import type { ReactNode } from "react";
import { linkClass, servicePanelClass } from "@/components/account-ui";
import { rupees } from "@/features/membership/labels";
export { useAccountData as useInternshipData, useAccountAction as useInternshipAction, formValues as values } from "@/lib/account-workflow";

export const internshipPanel = servicePanelClass;
export const internshipStatus = {
  submitted: "Awaiting review", approved: "Approved for payment", rejected: "Application declined",
  active: "Active", completed: "Completed", withdrawn: "Withdrawn", refunded: "Refunded",
};

export function optionLabel(option: InternshipOption) {
  const { host, duration, pricePaise } = internshipOptions[option];
  return `${host} · ${duration} · ${rupees(pricePaise)}`;
}

const dateTime = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
export const internshipDeadline = (deadline: string) => `${dateTime.format(new Date(deadline))} IST`;

export function InternshipNav() {
  return <nav aria-label="Internships" className="flex flex-wrap gap-4">
    <Link className={linkClass} href="/internships">Internship catalog</Link>
    <Link className={linkClass} href="/internships/my">My internships</Link>
  </nav>;
}

export function Placement({ placement }: { placement: NonNullable<InternshipApplication["placement"]> }) {
  return <section className={internshipPanel}>
    <h2 className="text-lg font-semibold">Placement</h2>
    <p>{placement.startsOn} to {placement.endsOn}</p>
    <p>Mentor · {placement.mentor}</p>
    <p className="break-words whitespace-pre-wrap">{placement.instructions}</p>
  </section>;
}

export function Attendance({ progress, children }: { progress: InternshipProgress; children?: ReactNode }) {
  return <section className={internshipPanel}>
    <h2 className="text-lg font-semibold">Attendance</h2>
    {children}
    {progress.attendance.length === 0 ? <p>Attendance has yet to be recorded.</p> :
      <ul className="space-y-1">
        {progress.attendance.map(({ day, status }) => <li key={day}>{day} · {status}</li>)}
      </ul>}
  </section>;
}
