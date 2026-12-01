"use client";

import { jobEmploymentLabels, jobEmploymentTypes, jobSectorLabels, jobSectors, type JobVacancy, type JobVacancyPage } from "@tig/contracts";
import Link from "@/components/site-link";
import { useRouter } from "next/navigation";
import { useCallback, type FormEvent } from "react";
import { AccountShell, buttonClass, fieldClass, linkClass, Notice } from "@/components/account-ui";
import { formValues, useAccountAction, useAccountData } from "@/lib/account-workflow";
import { accountGet, accountMutation } from "@/lib/auth-api";
import { jobInformationAdmin, jobInformationPath, useVacancyFilters, useVacancyPages,
  VacancyFilters, VacancyMetadata, vacancyPanel, vacancyQuery } from "./ui";

const endpoint = `${jobInformationAdmin}/listings`;

function AdminResults({ query }: { query: string }) {
  const results = useVacancyPages(useCallback((cursor?: string) => accountGet<JobVacancyPage>(vacancyQuery(endpoint, query, cursor)), [query]));
  return <>
    {results.feedback}
    {!results.listings && !results.feedback && <p role="status">Loading job listings…</p>}
    {results.listings?.length === 0 && <p role="status">No listings match these filters.</p>}
    <ul className="space-y-3">{results.listings?.map((listing) => <li key={listing.id} className={vacancyPanel}>
      <h2 className="text-lg font-semibold">
        <Link className={linkClass} href={`${jobInformationAdmin}/${listing.id}`}>{listing.title}</Link>
      </h2>
      <p className="capitalize">{listing.status}</p>
      <VacancyMetadata listing={listing} />
    </li>)}</ul>
    {results.more && <button className={buttonClass} type="button" onClick={results.more} disabled={results.busy}>Load more listings</button>}
  </>;
}

export function ManageVacancies() {
  const query = useVacancyFilters(true);
  return <AccountShell title="Manage Job Information" wide>
    <nav aria-label="Manage vacancies" className="flex flex-wrap items-center gap-4">
      <Link className={linkClass} href="/admin">Admin dashboard</Link>
      <Link className={buttonClass} href={`${jobInformationAdmin}/new`}>Create listing</Link>
    </nav>
    <VacancyFilters key={"filters:" + query} query={query} admin />
    <AdminResults key={"results:" + query} query={query} />
  </AccountShell>;
}

function localDateTime(deadline?: string) {
  if (!deadline) return "";
  const date = new Date(deadline);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 19);
}

function VacancyForm({ listing, disabled, onSubmit }: {
  listing?: JobVacancy; disabled: boolean; onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return <form className={vacancyPanel} onSubmit={onSubmit}>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="block">Job title<input name="title" defaultValue={listing?.title} className={fieldClass} maxLength={160} required /></label>
      <label className="block">Organization<input name="organization" defaultValue={listing?.organization} className={fieldClass} maxLength={160} required /></label>
      <label className="block">Sector<select name="sector" defaultValue={listing?.sector ?? ""} className={fieldClass} required>
        <option value="">Choose a sector</option>
        {jobSectors.map((sector) => <option key={sector} value={sector}>{jobSectorLabels[sector]}</option>)}
      </select></label>
      <label className="block">Employment type<select name="employmentType" defaultValue={listing?.employmentType ?? ""} className={fieldClass} required>
        <option value="">Choose an employment type</option>
        {jobEmploymentTypes.map((type) => <option key={type} value={type}>{jobEmploymentLabels[type]}</option>)}
      </select></label>
      <label className="block">Location<input name="location" defaultValue={listing?.location} className={fieldClass} maxLength={160} required /></label>
      <label className="block">Application deadline (your local time)
        <input name="deadline" type="datetime-local" step={1} defaultValue={localDateTime(listing?.deadline)} className={fieldClass} required />
      </label>
    </div>
    <label className="block">Source URL<input name="sourceUrl" type="url" defaultValue={listing?.sourceUrl} className={fieldClass} maxLength={2048} required /></label>
    <label className="block">Description<textarea name="description" defaultValue={listing?.description} className={fieldClass} maxLength={3000} required /></label>
    <label className="block">Eligibility criteria<textarea name="eligibility" defaultValue={listing?.eligibility} className={fieldClass} maxLength={2000} required /></label>
    <button className={buttonClass} type="submit" disabled={disabled}>{listing ? "Save listing changes" : "Create draft listing"}</button>
  </form>;
}

function normalizeDeadline(form: ReturnType<typeof formValues>) {
  return { ...form, deadline: new Date(String(form.deadline)).toISOString() };
}

export function NewVacancy() {
  const { busy, notice, run } = useAccountAction();
  const router = useRouter();
  return <AccountShell title="Create job listing" wide>
    <Link className={linkClass} href={jobInformationAdmin}>Manage Job Information</Link>
    {notice && <Notice {...notice} />}
    <VacancyForm disabled={busy} onSubmit={(event) => {
      const input = formValues(event);
      void run(async () => {
        const listing = await accountMutation<JobVacancy>(endpoint, normalizeDeadline(input));
        router.push(`${jobInformationAdmin}/${listing.id}`);
      });
    }} />
  </AccountShell>;
}

export function EditVacancy({ id }: { id: string }) {
  const path = `${endpoint}/${id}`;
  const { data, refresh, error } = useAccountData(useCallback(() => accountGet<JobVacancy>(path), [path]));
  const { busy, notice, run } = useAccountAction(refresh);
  function changePublication(status: "published" | "archived", revision: number) {
    return run(() => accountMutation(path, { status, revision }, "PATCH"),
      status === "published" ? "Listing published." : "Listing archived.");
  }
  return <AccountShell title={data?.title ?? "Manage job listing"} wide>
    <Link className={linkClass} href={jobInformationAdmin}>Manage Job Information</Link>
    {error && <Notice message={error} error />}
    {notice && <Notice {...notice} />}
    {!data && !error && <p role="status">Loading job listing…</p>}
    {data && <>
      <div className="flex flex-wrap items-center gap-4">
        <p className="capitalize">{data.status}</p>
        {data.status === "published" ? <>
          <Link className={linkClass} href={`${jobInformationPath}/${id}`}>View public listing</Link>
          <button className={linkClass} type="button" disabled={busy}
            onClick={() => void changePublication("archived", data.revision)}>Archive listing</button>
        </> : <>
          <button className={buttonClass} type="button" disabled={busy || data.availability === "closed"}
            onClick={() => void changePublication("published", data.revision)}>Publish listing</button>
          {data.status === "draft" && <button className={linkClass} type="button" disabled={busy}
            onClick={() => void changePublication("archived", data.revision)}>Archive listing</button>}
          {data.availability === "closed" && <p>Set a future deadline to publish this listing.</p>}
        </>}
      </div>
      <VacancyForm key={data.revision} listing={data} disabled={busy} onSubmit={(event) => {
        const input = formValues(event);
        void run(() => accountMutation(path, { ...normalizeDeadline(input), revision: data.revision }, "PUT"), "Listing changes saved.");
      }} />
    </>}
  </AccountShell>;
}
