"use client";

import type { StudyAbroadCase, StudyAbroadOffering, StudyAbroadOrder, StudyService } from "@tig/contracts";
import Link from "@/components/site-link";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { AccountShell, buttonClass, fieldClass, linkClass, Notice } from "@/components/account-ui";
import { rupees } from "@/features/membership/labels";
import { orderStatus } from "@/features/membership/payment-ui";
import { useRazorpayOrder } from "@/features/payments/use-razorpay-order";
import { formValues, useAccountAction, useAccountData } from "@/lib/account-workflow";
import { accountGet, accountMutation, ApiRequestError, publicGet } from "@/lib/auth-api";
import { studyCaseLabels, StudyChecklist, StudyNavigation, studyPanel, studyPaths, StudyStatus, StudyTimeline } from "./ui";

type ServiceProps = { service?: StudyService };
const deadlineFormat = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });

export function StudyAbroadCatalog({ service = "study-abroad" }: ServiceProps) {
  const { studyRoot, name, india } = studyPaths(service);
  const [query, setQuery] = useState("");
  const { data, error } = useAccountData(useCallback(() => publicGet<StudyAbroadOffering[]>(studyRoot + query), [studyRoot, query]));
  const [country, setCountry] = useState("");
  const countries = [...new Set(data?.map((offering) => offering.country))];
  const visible = data?.filter((offering) => !country || offering.country === country);
  return <AccountShell title={name} wide intro={{ description: india ? "Search college and program listings by location or field of study." : "Explore university and program offerings by country.", photo: india ? "campus" : "readingRoom" }}>
    <StudyNavigation service={service} />
    {error && <Notice message={error} error />}
    {!data && !error && <p role="status">Loading admission offerings…</p>}
    {india && <form className={studyPanel} onSubmit={(event) => {
      const input = formValues(event);
      const params = new URLSearchParams();
      for (const key of ["q", "state"]) {
        const value = String(input[key]).trim();
        if (value) params.set(key, value);
      }
      setQuery(params.size ? `?${params}` : "");
    }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">College, program, or city<input name="q" type="search" className={fieldClass} maxLength={120} /></label>
        <label className="block">State or union territory<input name="state" className={fieldClass} maxLength={100} /></label>
      </div>
      <button className={buttonClass} type="submit">Search colleges</button>
    </form>}
    {!india && countries.length > 0 && <label className="block max-w-xs">Country
      <select className={fieldClass} value={country} onChange={(event) => setCountry(event.target.value)}>
        <option value="">All countries</option>
        {countries.map((value) => <option key={value} value={value}>{value}</option>)}
      </select>
    </label>}
    {visible?.length === 0 && <p>{india ? "No colleges match your search." : "No university offerings are available."}</p>}
    <ul className="grid gap-4 sm:grid-cols-2">{visible?.map((offering) => <li key={offering.id} className={studyPanel}>
      <h2 className="text-lg font-semibold">
        <Link className={linkClass} href={`${studyRoot}/${offering.id}`}>{offering.university} · {offering.program}</Link>
      </h2>
      <p>{offering.admission ? `${offering.admission.city}, ${offering.admission.state}` : offering.country} · {rupees(offering.pricePaise)} service fee</p>
      {india && !offering.acceptingApplications && <p>Applications closed</p>}
    </li>)}</ul>
  </AccountShell>;
}

export function StudyOfferingDetail({ id, service = "study-abroad" }: ServiceProps & { id: string }) {
  const { studyRoot, name, india } = studyPaths(service);
  const { data, error } = useAccountData(useCallback(() => publicGet<StudyAbroadOffering>(`${studyRoot}/${id}`), [studyRoot, id]));
  const { busy, notice, run } = useAccountAction();
  const [signIn, setSignIn] = useState(false);
  const router = useRouter();
  return <AccountShell title={data?.university ?? (india ? "College offering" : "University offering")}>
    <StudyNavigation service={service} />
    {error && <Notice message={error} error />}
    {notice && <Notice {...notice} />}
    {signIn && <Link className={linkClass} href="/login">Sign in to start a case</Link>}
    {!data && !error && <p role="status">Loading offering…</p>}
    {data && <>
      <p className="font-semibold">{data.program} · {data.admission ? `${data.admission.city}, ${data.admission.state}` : data.country}</p>
      <p>{rupees(data.pricePaise)} {name} service fee</p>
      <p className="break-words whitespace-pre-wrap">{data.description}</p>
      {data.admission && <section className={studyPanel}>
        <h2 className="text-lg font-semibold">Admission eligibility</h2>
        <p className="break-words whitespace-pre-wrap">{data.admission.eligibility}</p>
        {data.deadline && <p>Apply by {deadlineFormat.format(new Date(data.deadline))} IST</p>}
      </section>}
      <section className={studyPanel}>
        <h2 className="text-lg font-semibold">Document checklist</h2>
        <ul className="space-y-2">{data.checklist.map((item) => <li key={item.label}>{item.label} · {item.required ? "Required" : "Optional"}</li>)}</ul>
      </section>
      {data.acceptingApplications ? <button className={buttonClass} type="button" disabled={busy} onClick={() => void run(async () => {
        try {
          const record = await accountMutation<StudyAbroadCase>(`${studyRoot}/requests`, { offeringId: id });
          router.push(record.canPay ? `${studyRoot}/orders/${record.orderId}` : `${studyRoot}/my/${record.id}`);
        } catch (cause) {
          if (cause instanceof ApiRequestError && cause.status === 401) setSignIn(true);
          throw cause;
        }
      })}>{india ? "Start admission application" : "Start Study Abroad case"}</button> : <p>Applications closed</p>}
    </>}
  </AccountShell>;
}

export function StudyAbroadPayment({ id, service = "study-abroad" }: ServiceProps & { id: string }) {
  const { studyRoot, name, india } = studyPaths(service);
  const { order, busy, notice, watchPayment, pay, reconcile } =
    useRazorpayOrder<StudyAbroadOrder>(`${studyRoot}-orders/${id}`, (value) => value.pricing.title);
  return <AccountShell title={`${name} payment`}>
    <StudyNavigation service={service} />
    {notice && <Notice {...notice} />}
    {!order && !notice && <p role="status">Loading your order…</p>}
    {order && <>
      <section className={studyPanel}>
        <h2 className="text-lg font-semibold">{order.pricing.title}</h2>
        <p>{rupees(order.pricing.totalPaise)} · {orderStatus(order)}{order.mode === "test" && " · Test mode"}</p>
        {order.receipt && <p className="break-words">Payment reference {order.receipt.paymentId}</p>}
        {order.refundedPaise > 0 && <p>Refunded {rupees(order.refundedPaise)}</p>}
      </section>
      {watchPayment && <p role="status">Waiting for Razorpay to confirm payment.</p>}
      <div className="flex flex-wrap gap-4">
        {order.studyCase.canPay && !watchPayment && <button className={buttonClass} type="button" disabled={busy}
          onClick={() => void pay()}>Pay with Razorpay</button>}
        <button className={linkClass} type="button" disabled={busy} onClick={() => void reconcile()}>Check payment status</button>
        <Link className={linkClass} href={`${studyRoot}/my/${order.studyCase.id}`}>{india ? "View admission application" : "View study abroad case"}</Link>
      </div>
    </>}
  </AccountShell>;
}

export function MyStudyAbroadCases({ service = "study-abroad" }: ServiceProps) {
  const { studyRoot, studyMine, india } = studyPaths(service);
  const { data, error } = useAccountData(useCallback(() => accountGet<StudyAbroadCase[]>(studyMine), [studyMine]));
  return <AccountShell title={india ? "My admission applications" : "My study abroad cases"}>
    <StudyNavigation service={service} />
    {error && <Notice message={error} error />}
    {!data && !error && <p role="status">Loading your cases…</p>}
    {data?.length === 0 && <p>{india ? "You have no admission applications." : "You have no study abroad cases."}</p>}
    <ul className="space-y-3">{data?.map((record) => <li key={record.id} className={studyPanel}>
      <Link className={linkClass} href={`${studyRoot}/my/${record.id}`}>{record.university} · {record.program}</Link>
      <p>{studyCaseLabels[record.status]}</p>
    </li>)}</ul>
  </AccountShell>;
}

export function StudyAbroadCaseDetail({ id, service = "study-abroad" }: ServiceProps & { id: string }) {
  const { studyRoot, studyMine, india } = studyPaths(service);
  const path = `${studyMine}/${id}`;
  const { data, error, refresh } = useAccountData(useCallback(() => accountGet<StudyAbroadCase>(path), [path]));
  const { busy, notice, run } = useAccountAction(refresh);
  const [confirm, setConfirm] = useState(false);
  return <AccountShell title={data?.university ?? (india ? "Admission application" : "Study abroad case")}>
    <StudyNavigation service={service} />
    {error && <Notice message={error} error />}
    {notice && <Notice {...notice} />}
    {!data && !error && <p role="status">Loading your case…</p>}
    {data && <>
      <StudyStatus record={data} service={service} />
      <Link className={linkClass} href={`${studyRoot}/orders/${data.orderId}`}>{data.canPay ? "Continue to payment" : "View payment status"}</Link>
      {data.admission?.guidance && <section className={studyPanel}>
        <h2 className="text-lg font-semibold">Admission guidance</h2>
        <p className="break-words whitespace-pre-wrap">{data.admission.guidance}</p>
      </section>}
      <StudyChecklist record={data} actions={(item) => data.canUpdateChecklist && item.status !== "accepted" &&
        <button className={linkClass} type="button" disabled={busy} onClick={() => void run(
          () => accountMutation(`${path}/checklist/${item.id}`, { ready: item.status !== "ready" }, "PUT"),
          "Checklist updated.",
        )}>{item.status === "ready" ? `Mark ${item.label} as pending` : `Mark ${item.label} as ready`}</button>} />
      <StudyTimeline record={data} service={service} />
      {["awaiting_payment", "active"].includes(data.status) && (confirm ? <section className={studyPanel}>
        <p>Cancel this service case? Any captured payment will go to staff refund review.</p>
        <div className="flex flex-wrap gap-4">
          <button className={buttonClass} type="button" disabled={busy} onClick={() => void run(async () => {
            await accountMutation(`${path}/cancel`, {});
            setConfirm(false);
          }, "Case cancelled.")}>Confirm cancellation</button>
          <button className={linkClass} type="button" disabled={busy} onClick={() => setConfirm(false)}>Keep case</button>
        </div>
      </section> : <button className={linkClass} type="button" onClick={() => setConfirm(true)}>Cancel case</button>)}
    </>}
  </AccountShell>;
}
