"use client";

import { studyAbroadFeePaise, studyInIndiaFeePaise, type StudyAbroadChecklistDraft, type StudyAbroadOffering, type StudyService } from "@tig/contracts";
import Link from "@/components/site-link";
import { useRouter } from "next/navigation";
import { useCallback, useState, type FormEvent } from "react";
import { AccountShell, buttonClass, fieldClass, linkClass, Notice } from "@/components/account-ui";
import { rupees } from "@/features/membership/labels";
import { formValues, useAccountAction, useAccountData } from "@/lib/account-workflow";
import { accountGet, accountMutation } from "@/lib/auth-api";
import { studyPanel, studyPaths } from "./ui";

type ServiceProps = { service?: StudyService };
function localDeadline(deadline?: string) {
  if (!deadline) return undefined;
  const date = new Date(deadline);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function OfferingForm({ offering, busy, service, submit }: {
  offering?: StudyAbroadOffering; busy: boolean; service: StudyService; submit: (input: object) => void;
}) {
  const { india, name } = studyPaths(service);
  const [items, setItems] = useState<StudyAbroadChecklistDraft[]>(offering?.checklist ?? [{ label: "", required: true }]);

  function update(index: number, draft: Partial<StudyAbroadChecklistDraft>) {
    setItems((current) => current.map((item, i) => i === index ? { ...item, ...draft } : item));
  }

  function save(event: FormEvent<HTMLFormElement>) {
    const { city, state, eligibility, guidance, deadline, ...input } = formValues(event);
    submit({ ...input, checklist: items, ...(india && {
      admission: { city, state, eligibility, guidance }, deadline: new Date(String(deadline)).toISOString(),
    }) });
  }

  return <form className={studyPanel} onSubmit={save}>
    <p>{rupees(india ? studyInIndiaFeePaise : studyAbroadFeePaise)} {name} service fee</p>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="block">{india ? "College" : "University"}<input name="university" className={fieldClass} required maxLength={160} defaultValue={offering?.university} /></label>
      {india ? <>
        <label className="block">City<input name="city" className={fieldClass} required maxLength={100} defaultValue={offering?.admission?.city} /></label>
        <label className="block">State or union territory<input name="state" className={fieldClass} required maxLength={100} defaultValue={offering?.admission?.state} /></label>
        <label className="block">Application deadline (your local time)<input type="datetime-local" name="deadline" className={fieldClass}
          required defaultValue={localDeadline(offering?.deadline)} /></label>
      </> : <label className="block">Country<input name="country" className={fieldClass} required maxLength={100} defaultValue={offering?.country} /></label>}
    </div>
    <label className="block">Program<input name="program" className={fieldClass} required maxLength={160} defaultValue={offering?.program} /></label>
    <label className="block">Description<textarea name="description" className={fieldClass} required maxLength={2500} defaultValue={offering?.description} /></label>
    {india && <>
      <label className="block">Admission eligibility<textarea name="eligibility" className={fieldClass} required maxLength={1500}
        defaultValue={offering?.admission?.eligibility} /></label>
      <label className="block">Guidance for paid applicants<textarea name="guidance" className={fieldClass} required maxLength={2500}
        defaultValue={offering?.admission?.guidance} /></label>
    </>}
    <fieldset className="space-y-3">
      <legend className="text-lg font-semibold">Document checklist</legend>
      {items.map((item, index) => <div key={index} className="space-y-2 rounded-lg border border-slate-200 p-3">
        <label className="block">Document {index + 1}<input className={fieldClass} required maxLength={160}
          value={item.label} onChange={(event) => update(index, { label: event.target.value })} /></label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={item.required} onChange={(event) => update(index, { required: event.target.checked })} />
          Required for document clearance
        </label>
        {items.length > 1 && <button className={linkClass} type="button"
          onClick={() => setItems((current) => current.filter((_, i) => index !== i))}>Remove document {index + 1}</button>}
      </div>)}
      <button className={linkClass} type="button" disabled={items.length >= 16}
        onClick={() => setItems((current) => [...current, { label: "", required: true }])}>Add checklist item</button>
    </fieldset>
    <button className={buttonClass} type="submit" disabled={busy}>{offering ? "Save offering changes" : "Create draft offering"}</button>
  </form>;
}

export function StudyAbroadAdmin({ service = "study-abroad" }: ServiceProps) {
  const { studyAdmin, name } = studyPaths(service);
  const { data, error } = useAccountData(useCallback(() => accountGet<StudyAbroadOffering[]>(`${studyAdmin}/offerings`), [studyAdmin]));
  return <AccountShell title={`Manage ${name}`} wide>
    <nav aria-label={`${name} administration`} className="flex flex-wrap items-center gap-4">
      <Link className={linkClass} href="/admin">Admin dashboard</Link>
      <Link className={linkClass} href={`${studyAdmin}/cases`}>Review {name} cases</Link>
      <Link className={buttonClass} href={`${studyAdmin}/new`}>Create offering</Link>
    </nav>
    {error && <Notice message={error} error />}
    {!data && !error && <p role="status">Loading university offerings…</p>}
    {data?.length === 0 && <p>No university offerings yet.</p>}
    <ul className="space-y-3">{data?.map((offering) => <li key={offering.id} className={studyPanel}>
      <Link className={linkClass} href={`${studyAdmin}/${offering.id}`}>{offering.university} · {offering.program}</Link>
      <p>{offering.country} · {offering.status}</p>
    </li>)}</ul>
  </AccountShell>;
}

export function NewStudyAbroadOffering({ service = "study-abroad" }: ServiceProps) {
  const { studyAdmin, name, india } = studyPaths(service);
  const { busy, notice, run } = useAccountAction();
  const router = useRouter();
  return <AccountShell title={india ? "Create college offering" : "Create university offering"} wide>
    <Link className={linkClass} href={studyAdmin}>Manage {name}</Link>
    {notice && <Notice {...notice} />}
    <OfferingForm busy={busy} service={service} submit={(input) => void run(async () => {
      const offering = await accountMutation<StudyAbroadOffering>(`${studyAdmin}/offerings`, input);
      router.push(`${studyAdmin}/${offering.id}`);
    })} />
  </AccountShell>;
}

export function EditStudyAbroadOffering({ id, service = "study-abroad" }: ServiceProps & { id: string }) {
  const { studyAdmin, studyRoot, name } = studyPaths(service);
  const path = `${studyAdmin}/offerings/${id}`;
  const { data, refresh, error } = useAccountData(useCallback(() => accountGet<StudyAbroadOffering>(path), [path]));
  const { busy, notice, run } = useAccountAction(refresh);
  return <AccountShell title={data?.university ?? "Manage university offering"} wide>
    <Link className={linkClass} href={studyAdmin}>Manage {name}</Link>
    {error && <Notice message={error} error />}
    {notice && <Notice {...notice} />}
    {!data && !error && <p role="status">Loading offering…</p>}
    {data && <>
      <div className="flex flex-wrap items-center gap-4">
        <p className="capitalize">{data.status}</p>
        {data.status === "published" ? <>
          <Link className={linkClass} href={`${studyRoot}/${id}`}>View public offering</Link>
          <button className={linkClass} type="button" disabled={busy} onClick={() => void run(
            () => accountMutation(path, { status: "archived" }, "PATCH"), "Offering archived.",
          )}>Archive offering</button>
        </> : <button className={buttonClass} type="button" disabled={busy} onClick={() => void run(
          () => accountMutation(path, { status: "published" }, "PATCH"), "Offering published.",
        )}>Publish offering</button>}
      </div>
      <OfferingForm key={JSON.stringify(data)} offering={data} busy={busy} service={service}
        submit={(input) => void run(() => accountMutation(path, input, "PUT"), "Offering changes saved.")} />
    </>}
  </AccountShell>;
}
