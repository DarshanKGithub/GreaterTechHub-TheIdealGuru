"use client";

import type { JobVacancy, JobVacancyPage, SavedJobVacancyPage } from "@tig/contracts";
import Link from "@/components/site-link";
import { useCallback, useState } from "react";
import { AccountShell, buttonClass, linkClass, Notice } from "@/components/account-ui";
import { useAccountAction, useAccountData } from "@/lib/account-workflow";
import { accountGet, accountMutation, ApiRequestError, publicGet } from "@/lib/auth-api";
import { jobInformationPath, savedJobsPath, useVacancyFilters, useVacancyPages, vacancyAvailability, vacancyDeadline,
  VacancyFilters, VacancyMetadata, VacancyNavigation, vacancyPanel, vacancyQuery } from "./ui";

function PublicVacancies({ query }: { query: string }) {
  const results = useVacancyPages(useCallback((cursor?: string) =>
    publicGet<JobVacancyPage>(vacancyQuery(jobInformationPath, query, cursor)), [query]));
  return <>
    {results.feedback}
    {!results.listings && !results.feedback && <p role="status">Loading vacancies…</p>}
    {results.listings?.length === 0 && <p role="status">No job listings match these filters.</p>}
    <ul className="grid gap-4 sm:grid-cols-2">{results.listings?.map((listing) => <li key={listing.id} className={vacancyPanel}>
      <h2 className="break-words text-lg font-semibold">
        <Link className={linkClass} href={`${jobInformationPath}/${listing.id}`}>{listing.title}</Link>
      </h2>
      <VacancyMetadata listing={listing} />
    </li>)}</ul>
    {results.more && <button className={buttonClass} type="button" onClick={results.more} disabled={results.busy}>Load more listings</button>}
  </>;
}

export function JobInformationCatalog() {
  const query = useVacancyFilters();
  return <AccountShell title="Job Information" wide intro={{ description: "Find government and private-sector vacancies that match your interests.", photo: "workspace" }}>
    <VacancyNavigation />
    <VacancyFilters key={"filters:" + query} query={query} />
    <PublicVacancies key={"results:" + query} query={query} />
  </AccountShell>;
}

export function JobInformationDetail({ id }: { id: string }) {
  const { data, error } = useAccountData(useCallback(() => publicGet<JobVacancy>(`${jobInformationPath}/${id}`), [id]));
  const { busy, notice, run } = useAccountAction();
  const [saved, setSaved] = useState(false);
  const [signIn, setSignIn] = useState(false);
  return <AccountShell title={data?.title ?? "Job listing"}>
    <VacancyNavigation />
    {error && <Notice message={error} error />}
    {notice && <Notice {...notice} />}
    {signIn && <Link className={linkClass} href="/login">Sign in to save listings</Link>}
    {!data && !error && <p role="status">Loading job listing…</p>}
    {data && <>
      <section className={vacancyPanel}>
        <VacancyMetadata listing={data} />
        <p className="break-words whitespace-pre-wrap">{data.description}</p>
      </section>
      <section className={vacancyPanel}>
        <h2 className="text-lg font-semibold">Eligibility</h2>
        <p className="break-words whitespace-pre-wrap">{data.eligibility}</p>
      </section>
      <div className="flex flex-wrap items-center gap-4">
        <a className={linkClass} href={data.sourceUrl} target="_blank" rel="noopener noreferrer">Open source notice (new tab)</a>
        {saved ? <Link className={linkClass} href={`${jobInformationPath}/saved`}>View saved listings</Link>
          : <button className={buttonClass} type="button" disabled={busy} onClick={() => void run(async () => {
            try {
              await accountMutation(`${jobInformationPath}/requests`, { listingId: id });
              setSaved(true);
              setSignIn(false);
            } catch (cause) {
              if (cause instanceof ApiRequestError && cause.status === 401) setSignIn(true);
              throw cause;
            }
          }, "Listing saved.")}>Save listing</button>}
      </div>
    </>}
  </AccountShell>;
}

export function SavedJobListings() {
  const results = useVacancyPages(useCallback((cursor?: string) =>
    accountGet<SavedJobVacancyPage>(vacancyQuery(savedJobsPath, "", cursor)), []));
  const { busy, notice, run } = useAccountAction();
  const [signIn, setSignIn] = useState(false);
  return <AccountShell title="Saved job listings">
    <VacancyNavigation />
    {results.feedback}
    {notice && <Notice {...notice} />}
    {(signIn || results.needsSignIn) && <Link className={linkClass} href="/login">Sign in</Link>}
    {!results.listings && !results.feedback && <p role="status">Loading saved listings…</p>}
    {results.listings?.length === 0 && <p role="status">You have no saved listings.</p>}
    <ul className="space-y-3">{results.listings?.map((listing) => <li key={listing.id} className={vacancyPanel}>
      <h2 className="break-words text-lg font-semibold">{listing.availability === "unavailable" ? listing.title :
        <Link className={linkClass} href={`${jobInformationPath}/${listing.id}`}>{listing.title}</Link>}</h2>
      <p>{listing.organization} · {vacancyAvailability[listing.availability]}</p>
      {listing.availability !== "unavailable" && <p>Deadline {vacancyDeadline(listing.deadline)}</p>}
      <button type="button" className={linkClass} disabled={busy} aria-label={`Remove ${listing.title} from saved listings`}
        onClick={() => void run(async () => {
          try {
            await accountMutation(`${savedJobsPath}/${listing.id}`, {}, "DELETE");
            results.remove(listing.id);
          } catch (cause) {
            if (cause instanceof ApiRequestError && cause.status === 401) setSignIn(true);
            throw cause;
          }
        }, "Listing removed.")}>Remove</button>
    </li>)}</ul>
    {results.more && <button className={buttonClass} type="button" onClick={results.more} disabled={results.busy}>Load more saved listings</button>}
  </AccountShell>;
}
