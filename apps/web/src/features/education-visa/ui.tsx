import type { VisaCase, VisaCaseStatus, VisaDocumentIntent, VisaItem } from "@tig/contracts";
import Link from "@/components/site-link";
import type { ReactNode } from "react";
import { linkClass, servicePanelClass } from "@/components/account-ui";
import { formatDate } from "@/features/membership/payment-ui";
import { accountFile, accountMutation } from "@/lib/auth-api";

export const visaPath = "/education-visa";
export const visaMine = "/me/education-visa";
export const visaAdmin = "/admin/education-visa";
export const visaPanel = servicePanelClass;
export const visaStatus: Record<VisaCaseStatus, string> = {
  requested: "Awaiting quote", quoted: "Quote issued", active: "Document review", submitted: "Application submitted",
  decided: "Visa decision recorded", cancelled: "Cancelled", refunded: "Refunded",
};
const itemStatus = { pending: "Awaiting document", uploaded: "Ready for review", changes_requested: "Changes requested", accepted: "Accepted" };
const suffix = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png" };
const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 0, maximumFractionDigits: 2 });
export const visaRupees = (paise: number) => inr.format(paise / 100);

export async function downloadVisaDocument(item: VisaItem) {
  if (!item.document) return;
  const { path } = await accountMutation<VisaDocumentIntent>(`/documents/${item.id}/download-intents`, {});
  const url = URL.createObjectURL(await accountFile(path, [item.document.type]));
  const link = document.createElement("a");
  link.href = url;
  link.download = `visa-document.${suffix[item.document.type]}`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function VisaNavigation() {
  return <nav className="flex flex-wrap gap-4" aria-label="Education Visa">
    <Link className={linkClass} href={visaPath}>Visa destinations</Link>
    <Link className={linkClass} href={`${visaPath}/my`}>My visa cases</Link>
  </nav>;
}

export function VisaQuotePanel({ record, children }: { record: VisaCase; children?: ReactNode }) {
  return <section className={visaPanel}>
    <h2 className="text-lg font-semibold">Service quote</h2>
    {record.quote ? <>
      <p className="font-semibold">{visaRupees(record.quote.amountPaise)}</p>
      <p>Expires {formatDate(record.quote.expiresAt)}{record.quote.expired && " · Expired"}</p>
      {record.quote.note && <p className="break-words whitespace-pre-wrap">{record.quote.note}</p>}
    </> : <p>Staff will prepare a quote for this destination.</p>}
    {children}
  </section>;
}

export function VisaChecklist({ record, actions }: { record: VisaCase; actions: (item: VisaItem) => ReactNode }) {
  return <section className={visaPanel}>
    <h2 className="text-lg font-semibold">Document checklist</h2>
    <ul className="space-y-3">{record.checklist.map((item) => <li className="space-y-2 border-t border-slate-200 pt-3" key={item.id}>
      <h3 className="font-semibold">{item.label}</h3>
      <p>{item.required ? "Required" : "Optional"} · {itemStatus[item.status]}</p>
      {item.reviewNote && <p className="break-words whitespace-pre-wrap">{item.reviewNote}</p>}
      {actions(item)}
    </li>)}</ul>
  </section>;
}

export function VisaTimeline({ record }: { record: VisaCase }) {
  return <section className={visaPanel}>
    <h2 className="text-lg font-semibold">Application history</h2>
    <ol className="space-y-3">{record.history.map(({ status, at, note }, index) => <li key={index}>
      <p>{visaStatus[status]} · {formatDate(at)}</p>
      {note && <p className="break-words whitespace-pre-wrap">{note}</p>}
    </li>)}</ol>
  </section>;
}
