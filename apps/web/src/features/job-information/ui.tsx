"use client";

import { jobEmploymentLabels, jobEmploymentTypes, jobSectorLabels, jobSectors, type JobVacancy } from "@tig/contracts";
import Link from "@/components/site-link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { buttonClass, fieldClass, linkClass, Notice, servicePanelClass } from "@/components/account-ui";
import { useAccountAction } from "@/lib/account-workflow";
import { ApiRequestError, errorMessage } from "@/lib/auth-api";

export const jobInformationPath = "/job-information";
export const jobInformationAdmin = "/admin/job-information";
export const savedJobsPath = "/me/job-information";
export const vacancyPanel = servicePanelClass;

const dateTime = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
export const vacancyDeadline = (deadline: string) => `${dateTime.format(new Date(deadline))} IST`;
export const vacancyAvailability = { open: "Open", closed: "Closed", unavailable: "Unavailable" };

export function VacancyNavigation() {
  return <nav aria-label="Job information" className="flex flex-wrap gap-4">
    <Link className={linkClass} href={jobInformationPath}>Browse vacancies</Link>
    <Link className={linkClass} href={`${jobInformationPath}/saved`}>Saved listings</Link>
  </nav>;
}

export function VacancyMetadata({ listing }: { listing: JobVacancy }) {
  return <>
    <p className="break-words">{listing.organization} · {jobSectorLabels[listing.sector]}</p>
    <p className="break-words">{listing.location} · {jobEmploymentLabels[listing.employmentType]}</p>
    <p>{vacancyAvailability[listing.availability]} · Deadline {vacancyDeadline(listing.deadline)}</p>
  </>;
}

const filters = ["q", "sector", "location", "employmentType", "availability", "status"] as const;

export function useVacancyFilters(admin = false) {
  const params = useSearchParams();
  const query = new URLSearchParams();
  for (const key of filters) {
    const value = params.get(key);
    if (value && (admin || key !== "status")) query.set(key, value);
  }
  return query.toString();
}

export function VacancyFilters({ query, admin = false }: { query: string; admin?: boolean }) {
  const params = new URLSearchParams(query);
  const router = useRouter();
  const path = usePathname();
  return <form className={vacancyPanel} role="search" aria-label="Filter job listings" onSubmit={(event) => {
    event.preventDefault();
    const input = new FormData(event.currentTarget);
    const updated = new URLSearchParams();
    for (const key of filters) {
      const value = String(input.get(key) ?? "").trim();
      if (value) updated.set(key, value);
    }
    router.push(updated.size ? `${path}?${updated}` : path);
  }}>
    <label className="block">Search vacancies<input type="search" name="q" maxLength={120} className={fieldClass}
      defaultValue={params.get("q") ?? ""} placeholder="Title, employer or keyword" /></label>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <label className="block">Sector<select name="sector" className={fieldClass} defaultValue={params.get("sector") ?? ""}>
        <option value="">All sectors</option>
        {jobSectors.map((sector) => <option key={sector} value={sector}>{jobSectorLabels[sector]}</option>)}
      </select></label>
      <label className="block">Location<input name="location" className={fieldClass}
        defaultValue={params.get("location") ?? ""} maxLength={160} /></label>
      <label className="block">Employment type<select name="employmentType" className={fieldClass} defaultValue={params.get("employmentType") ?? ""}>
        <option value="">All employment types</option>
        {jobEmploymentTypes.map((type) => <option key={type} value={type}>{jobEmploymentLabels[type]}</option>)}
      </select></label>
      <label className="block">Deadline status<select name="availability" className={fieldClass} defaultValue={params.get("availability") ?? (admin ? "all" : "open")}>
        <option value="open">Open only</option><option value="closed">Closed only</option><option value="all">All deadlines</option>
      </select></label>
      {admin && <label className="block">Publication status<select name="status" className={fieldClass} defaultValue={params.get("status") ?? ""}>
        <option value="">All statuses</option><option value="draft">Draft</option><option value="published">Published</option><option value="archived">Archived</option>
      </select></label>}
    </div>
    <div className="flex flex-wrap items-center gap-4">
      <button className={buttonClass} type="submit">Search jobs</button>
      {query && <Link className={linkClass} href={path}>Clear filters</Link>}
    </div>
  </form>;
}

type Page<T> = { listings: T[]; nextCursor?: string };

export function vacancyQuery(path: string, query: string, cursor?: string) {
  const params = new URLSearchParams(query);
  if (cursor) params.set("cursor", cursor);
  return params.size ? `${path}?${params}` : path;
}

export function useVacancyPages<T extends { id: string }>(fetchPage: (cursor?: string) => Promise<Page<T>>) {
  const [page, setPage] = useState<Page<T>>();
  const [error, setError] = useState("");
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const { busy, notice, run } = useAccountAction();
  useEffect(() => {
    let active = true;
    fetchPage().then((result) => { if (active) setPage(result); })
      .catch((cause: unknown) => {
        if (!active) return;
        setError(errorMessage(cause));
        setNeedsSignIn(cause instanceof ApiRequestError && cause.status === 401);
      });
    return () => { active = false; };
  }, [fetchPage]);
  const cursor = page?.nextCursor;
  return {
    listings: page?.listings,
    busy,
    needsSignIn,
    feedback: error ? <Notice message={error} error /> : notice && <Notice {...notice} />,
    more: cursor ? () => void run(async () => {
      const next = await fetchPage(cursor);
      setPage((current) => ({
        ...next, listings: [...new Map([...(current?.listings ?? []), ...next.listings].map((item) => [item.id, item])).values()],
      }));
    }) : undefined,
    remove: (id: string) => setPage((current) => current && { ...current, listings: current.listings.filter((entry) => entry.id !== id) }),
  };
}
