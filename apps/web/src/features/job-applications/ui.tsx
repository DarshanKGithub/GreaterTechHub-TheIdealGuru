import { jobPackageOptions, type JobApplication, type JobPackage } from "@tig/contracts";
import Link from "@/components/site-link";
import { linkClass, servicePanelClass } from "@/components/account-ui";
import { rupees } from "@/features/membership/labels";
import { formatDate } from "@/features/membership/payment-ui";

export const jobRoot = "/job-applications";
export const jobPanel = servicePanelClass;
export const jobStatus = {
  submitted: "Submitted to staff", reviewing: "Under review", sent: "Sent to company",
  accepted: "Accepted", rejected: "Rejected", withdrawn: "Withdrawn",
};

export function packageTerms(offer: Pick<JobPackage, "option" | "pricePaise" | "validityDays">) {
  return [jobPackageOptions[offer.option].label, rupees(offer.pricePaise),
    offer.validityDays && `${offer.validityDays} days from payment`].filter(Boolean).join(" · ");
}

export function JobNavigation() {
  return <nav aria-label="Job application services" className="flex flex-wrap gap-4">
    <Link className={linkClass} href={jobRoot}>Application packages</Link>
    <Link className={linkClass} href={`${jobRoot}/my`}>My job applications</Link>
  </nav>;
}

export function JobTimeline({ application }: { application: JobApplication }) {
  return <section className={jobPanel}>
    <h2 className="font-semibold">Application history</h2>
    <ol className="space-y-2">
      {application.history.map(({ status, at, note }, index) => <li key={index}>
        <p>{jobStatus[status]} · {formatDate(at)}</p>
        {note && <p className="break-words whitespace-pre-wrap">{note}</p>}
      </li>)}
    </ol>
  </section>;
}
