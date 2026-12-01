"use client";

import type { StaffVisaCase, VisaChecklistEntry, VisaOffering } from "@tig/contracts";
import Link from "@/components/site-link";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { AccountShell, buttonClass, fieldClass, linkClass, Notice } from "@/components/account-ui";
import { formValues, useAccountAction, useAccountData } from "@/lib/account-workflow";
import { accountGet, accountMutation } from "@/lib/auth-api";
import { downloadVisaDocument, visaAdmin, VisaChecklist, visaPanel, VisaQuotePanel, visaStatus, VisaTimeline } from "./ui";

const offerings = `${visaAdmin}/offerings`;
const cases = `${visaAdmin}/cases`;

export function ManageVisa() {
  const { data, error } = useAccountData(useCallback(async () => {
    const [listings, queue] = await Promise.all([accountGet<VisaOffering[]>(offerings), accountGet<StaffVisaCase[]>(cases)]);
    return { listings, queue };
  }, []));
  return <AccountShell title="Manage Education Visa" wide>
    <nav className="flex flex-wrap gap-4" aria-label="Visa administration">
      <Link className={linkClass} href="/admin">Admin dashboard</Link>
      <Link className={buttonClass} href={`${visaAdmin}/new`}>Create visa offering</Link>
    </nav>
    {error && <Notice message={error} error />}
    {!data && !error && <p role="status">Loading visa management…</p>}
    {data && <div className="grid gap-4 sm:grid-cols-2">
      <section className={visaPanel}>
        <h2 className="text-lg font-semibold">Visa destinations</h2>
        {data.listings.length === 0 && <p>No visa offerings yet.</p>}
        <ul className="space-y-3">{data.listings.map((offering) => <li key={offering.id}>
          <Link className={linkClass} href={`${visaAdmin}/${offering.id}`}>{offering.country} · {offering.title}</Link>
          <p>{offering.status}</p>
        </li>)}</ul>
      </section>
      <section className={visaPanel}>
        <h2 className="text-lg font-semibold">Visa cases</h2>
        {data.queue.length === 0 && <p>No visa cases yet.</p>}
        <ul className="space-y-3">{data.queue.map((record) => <li key={record.id}>
          <Link className={linkClass} href={`${cases}/${record.id}`}>{record.applicantName} · {record.country} · {record.title}</Link>
          <p>{visaStatus[record.status]}</p>
        </li>)}</ul>
      </section>
    </div>}
  </AccountShell>;
}

function OfferingForm({ offering, busy, save }: { offering?: VisaOffering; busy: boolean; save: (input: object) => void }) {
  const [checklist, setChecklist] = useState<VisaChecklistEntry[]>(offering?.checklist ?? [{ label: "", required: true }]);
  function update(index: number, change: Partial<VisaChecklistEntry>) {
    setChecklist((items) => items.map((item, position) => position === index ? { ...item, ...change } : item));
  }
  return <form className={visaPanel} onSubmit={(event) => save({ ...formValues(event), checklist })}>
    <label className="block">Country<input name="country" className={fieldClass} required maxLength={100} defaultValue={offering?.country} /></label>
    <label className="block">Offering title<input name="title" className={fieldClass} required maxLength={160} defaultValue={offering?.title} /></label>
    <label className="block">Description<textarea name="description" className={fieldClass} required maxLength={2500} defaultValue={offering?.description} /></label>
    <fieldset className="space-y-3">
      <legend className="text-lg font-semibold">Country checklist</legend>
      {checklist.map((item, index) => <div key={index} className="space-y-2 rounded-lg border border-slate-200 p-3">
        <label className="block">Document {index + 1}<input className={fieldClass} required maxLength={160} value={item.label}
          onChange={(event) => update(index, { label: event.target.value })} /></label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={item.required}
          onChange={(event) => update(index, { required: event.target.checked })} />Required before submission</label>
        {checklist.length > 1 && <button className={linkClass} type="button"
          onClick={() => setChecklist((items) => items.filter((_, position) => position !== index))}>Remove document {index + 1}</button>}
      </div>)}
      <button className={linkClass} type="button" disabled={checklist.length >= 16}
        onClick={() => setChecklist((items) => [...items, { label: "", required: true }])}>Add checklist item</button>
    </fieldset>
    <button className={buttonClass} type="submit" disabled={busy}>{offering ? "Save offering changes" : "Create draft offering"}</button>
  </form>;
}

export function NewVisaOffering() {
  const router = useRouter();
  const { busy, notice, run } = useAccountAction();
  return <AccountShell title="Create visa offering" wide>
    <Link className={linkClass} href={visaAdmin}>Manage Education Visa</Link>
    {notice && <Notice {...notice} />}
    <OfferingForm busy={busy} save={(input) => void run(async () => {
      const result = await accountMutation<VisaOffering>(offerings, input);
      router.push(`${visaAdmin}/${result.id}`);
    })} />
  </AccountShell>;
}

export function EditVisaOffering({ id }: { id: string }) {
  const path = `${offerings}/${id}`;
  const { data, error, refresh } = useAccountData(useCallback(() => accountGet<VisaOffering>(path), [path]));
  const { busy, notice, run } = useAccountAction(refresh);
  return <AccountShell title={data?.title ?? "Manage visa offering"} wide>
    <Link className={linkClass} href={visaAdmin}>Manage Education Visa</Link>
    {error && <Notice message={error} error />}
    {notice && <Notice {...notice} />}
    {!data && !error && <p role="status">Loading offering…</p>}
    {data && <>
      <p className="capitalize">{data.status}</p>
      {data.status === "published" ? <button type="button" className={linkClass} disabled={busy} onClick={() => void run(
        () => accountMutation(path, { status: "archived" }, "PATCH"), "Offering archived.",
      )}>Archive offering</button> : <button type="button" className={buttonClass} disabled={busy} onClick={() => void run(
        () => accountMutation(path, { status: "published" }, "PATCH"), "Offering published.",
      )}>Publish offering</button>}
      <OfferingForm key={JSON.stringify(data)} offering={data} busy={busy} save={(input) => void run(
        () => accountMutation(path, input, "PUT"), "Offering changes saved.",
      )} />
    </>}
  </AccountShell>;
}

export function ManageVisaCase({ id }: { id: string }) {
  const path = `${cases}/${id}`;
  const { data, error, refresh } = useAccountData(useCallback(() => accountGet<StaffVisaCase>(path), [path]));
  const { busy, notice, run } = useAccountAction(refresh);
  const canQuote = data?.status === "requested" || (data?.status === "quoted" && (!data.quote?.orderId || data.quote.expired));
  const next = data?.status === "active" ? "submitted" : data?.status === "submitted" ? "decided" : undefined;
  return <AccountShell title="Manage education visa case" wide>
    <Link className={linkClass} href={visaAdmin}>Manage Education Visa</Link>
    {error && <Notice message={error} error />}
    {notice && <Notice {...notice} />}
    {!data && !error && <p role="status">Loading visa case…</p>}
    {data && <>
      <section className={visaPanel}>
        <h2 className="text-lg font-semibold">{data.applicantName} · {data.country} · {data.title}</h2>
        <p className="break-words">{data.applicantEmail}</p>
        <p>{visaStatus[data.status]}</p>
      </section>
      <VisaQuotePanel record={data}>
        {canQuote && <form className="space-y-3" onSubmit={(event) => {
          const input = formValues(event);
          void run(() => accountMutation(`${path}/quotes`, {
            amountPaise: Math.round(Number(input.amount) * 100),
            expiresAt: new Date(String(input.expiry)).toISOString(),
            note: String(input.note).trim() || undefined,
          }), "Quote issued.", event.currentTarget);
        }}>
          <label className="block">Quote amount in rupees<input className={fieldClass} type="number" name="amount" min={1} max={1_000_000} step="0.01" required /></label>
          <label className="block">Quote expiry (your local time)<input className={fieldClass} type="datetime-local" name="expiry" required /></label>
          <label className="block">Quote note<textarea className={fieldClass} name="note" maxLength={1000} /></label>
          <button type="submit" className={buttonClass} disabled={busy}>Issue quote</button>
        </form>}
      </VisaQuotePanel>
      <VisaChecklist record={data} actions={(item) => <>
        {item.document && ["active", "submitted", "decided"].includes(data.status) && <button className={linkClass} type="button" disabled={busy}
          onClick={() => void run(() => downloadVisaDocument(item))}>Download {item.label}</button>}
        {data.status === "active" && item.status === "uploaded" && item.document && <form className="space-y-2" onSubmit={(event) => {
          const { status, note } = formValues(event);
          void run(() => accountMutation(`${path}/checklist/${item.id}`, {
            status, version: item.document?.version, note: String(note).trim() || undefined,
          }, "PATCH"), "Document review saved.");
        }}>
          <label className="block">Review {item.label}<select name="status" className={fieldClass} defaultValue="" required>
            <option value="">Choose a decision</option><option value="accepted">Accept</option><option value="changes_requested">Request changes</option>
          </select></label>
          <label className="block">Review note for {item.label}<input name="note" className={fieldClass} maxLength={1000} /></label>
          <button className={buttonClass} type="submit" disabled={busy}>Save review for {item.label}</button>
        </form>}
      </>} />
      {next && <form className={visaPanel} onSubmit={(event) => {
        const { note } = formValues(event);
        void run(() => accountMutation(`${path}/status`, { status: next, note: String(note).trim() || undefined }, "PATCH"),
          "Visa status recorded.", event.currentTarget);
      }}>
        <label className="block">{next === "decided" ? "Visa decision" : "Submission note (optional)"}
          <textarea className={fieldClass} name="note" maxLength={1000} required={next === "decided"} /></label>
        <button className={buttonClass} type="submit" disabled={busy}>{next === "decided" ? "Record visa decision" : "Record application submission"}</button>
      </form>}
      <VisaTimeline record={data} />
    </>}
  </AccountShell>;
}
