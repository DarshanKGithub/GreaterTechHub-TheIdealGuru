import type { StudyAbroadCase, StudyAbroadCaseEvent, StudyAbroadCaseStatus, StudyAbroadDocumentState, StudyService } from "@tig/contracts";
import Link from "@/components/site-link";
import type { ReactNode } from "react";
import { linkClass, servicePanelClass } from "@/components/account-ui";
import { formatDate } from "@/features/membership/payment-ui";

export const studyPaths = (service: StudyService) => {
  const studyRoot = `/${service}`;
  const india = service === "study-in-india";
  return { studyRoot, studyMine: `/me${studyRoot}`, studyStaff: `/staff${studyRoot}`, studyAdmin: `/admin${studyRoot}`,
    name: india ? "Study in India" : "Study Abroad", india };
};
export const studyPanel = servicePanelClass;
export const studyCaseLabels: Record<StudyAbroadCaseStatus, string> = {
  awaiting_payment: "Awaiting payment", active: "Active", completed: "Completed", cancelled: "Cancelled", refunded: "Refunded",
};
export const studyEventLabels: Record<StudyAbroadCaseEvent["event"], string> = {
  requested: "Case opened", payment_confirmed: "Payment confirmed", manager_assigned: "Case manager assigned",
  preparing_documents: "Preparing documents", ready_to_apply: "Ready to apply", submitted: "Application submitted",
  decision_recorded: "University decision recorded", completed: "Case completed", cancelled: "Case cancelled", refunded: "Payment refunded",
};
export const checklistLabels: Record<StudyAbroadDocumentState, string> = {
  pending: "Pending", ready: "Ready for review", changes_requested: "Changes requested", accepted: "Accepted",
};

export function StudyNavigation({ service }: { service: StudyService }) {
  const { studyRoot, name, india } = studyPaths(service);
  return <nav aria-label={name} className="flex flex-wrap gap-4">
    <Link className={linkClass} href={studyRoot}>{india ? "College catalog" : "University catalog"}</Link>
    <Link className={linkClass} href={`${studyRoot}/my`}>{india ? "My admission applications" : "My study abroad cases"}</Link>
  </nav>;
}

function eventLabel(event: StudyAbroadCaseEvent["event"], service: StudyService) {
  return event === "decision_recorded" && service === "study-in-india" ? "Admission decision recorded" : studyEventLabels[event];
}

export function StudyStatus({ record, service }: { record: StudyAbroadCase; service: StudyService }) {
  return <div className={studyPanel}>
    <p>{record.program} · {record.admission ? `${record.admission.city}, ${record.admission.state}` : record.country}</p>
    <p>{studyCaseLabels[record.status]}{(record.status === "active" || record.status === "completed") && ` · ${eventLabel(record.milestone, service)}`}</p>
    {record.manager ? <p>Case manager · {record.manager.name}</p>
      : service === "study-abroad" && record.status === "active" && <p>A case manager will be assigned.</p>}
  </div>;
}

export function StudyChecklist({ record, actions }: {
  record: StudyAbroadCase; actions?: (item: StudyAbroadCase["checklist"][number]) => ReactNode;
}) {
  return <section className={studyPanel}>
    <h2 className="text-lg font-semibold">Document checklist</h2>
    <ul className="space-y-3">
      {record.checklist.map((item) => <li key={item.id} className="space-y-2 border-t border-slate-200 pt-3">
        <h3 className="break-words font-semibold">{item.label}</h3>
        <p>{item.required ? "Required" : "Optional"} · {checklistLabels[item.status]}</p>
        {item.reviewNote && <p className="break-words whitespace-pre-wrap">{item.reviewNote}</p>}
        {actions?.(item)}
      </li>)}
    </ul>
  </section>;
}

export function StudyTimeline({ record, service }: { record: StudyAbroadCase; service: StudyService }) {
  return <section className={studyPanel}>
    <h2 className="text-lg font-semibold">Milestone history</h2>
    <ol className="space-y-3">
      {record.history.map(({ event, at, note }, index) => <li key={index}>
        <p>{eventLabel(event, service)} · {formatDate(at)}</p>
        {note && <p className="break-words whitespace-pre-wrap">{note}</p>}
      </li>)}
    </ol>
  </section>;
}
