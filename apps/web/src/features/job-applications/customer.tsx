"use client";

import { jobResumeConsentVersion, type JobApplication, type JobPackage, type JobPackageOrder,
  type MyJobApplications, type Resume, type ResumeSummary } from "@tig/contracts";
import Link from "@/components/site-link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AccountShell, buttonClass, fieldClass, linkClass, Notice } from "@/components/account-ui";
import { formatDate, orderStatus } from "@/features/membership/payment-ui";
import { useRazorpayOrder } from "@/features/payments/use-razorpay-order";
import { ResumePreview } from "@/features/resumes/resume-preview";
import { formValues, useAccountAction, useAccountData } from "@/lib/account-workflow";
import { accountGet, accountMutation, ApiRequestError, errorMessage, publicGet } from "@/lib/auth-api";
import { JobNavigation, JobTimeline, jobPanel, jobRoot, jobStatus, packageTerms } from "./ui";

const mine = "/me/job-applications";
const orders = "/job-package-orders";
const orderUrl = (id: string) => `${jobRoot}/orders/${id}`;

export function JobPackageCatalog() {
  const { data, error } = useAccountData(useCallback(() => publicGet<JobPackage[]>(jobRoot), []));
  return <AccountShell title="Job application packages" wide intro={{ description: "Compare application packages and choose how many companies to apply to.", photo: "workspace" }}>
    <JobNavigation />
    {error && <Notice message={error} error />}
    {!data && !error && <p role="status">Loading application packages…</p>}
    {data?.length === 0 && <p>No application packages are currently available.</p>}
    <ul className="grid gap-4 sm:grid-cols-2">
      {data?.map((offer) => <li className={jobPanel} key={offer.id}>
        <h2 className="text-lg font-semibold"><Link className={linkClass} href={`${jobRoot}/${offer.id}`}>{offer.title}</Link></h2>
        <p>{packageTerms(offer)}</p>
        <p className="break-words whitespace-pre-wrap">{offer.description}</p>
      </li>)}
    </ul>
  </AccountShell>;
}

export function JobPackageDetail({ id }: { id: string }) {
  const { data, error } = useAccountData(useCallback(() => publicGet<JobPackage>(`${jobRoot}/${id}`), [id]));
  const { busy, notice, run } = useAccountAction();
  const [signIn, setSignIn] = useState(false);
  const router = useRouter();
  return <AccountShell title={data?.title ?? "Job application package"}>
    <JobNavigation />
    {error && <Notice message={error} error />}
    {notice && <Notice {...notice} />}
    {signIn && <Link className={linkClass} href="/login">Sign in to buy a package</Link>}
    {!data && !error && <p role="status">Loading package…</p>}
    {data && <>
      <p className="font-semibold">{packageTerms(data)}</p>
      <p className="break-words whitespace-pre-wrap">{data.description}</p>
      <p>Choose a company, role, and saved resume for each application. Staff review and send applications with your permission.</p>
      <button className={buttonClass} type="button" disabled={busy} onClick={() => void run(async () => {
        try {
          const order = await accountMutation<JobPackageOrder>(orders, { packageId: id });
          router.push(orderUrl(order.id));
        } catch (cause) {
          if (cause instanceof ApiRequestError && cause.status === 401) setSignIn(true);
          throw cause;
        }
      })}>Continue to payment</button>
    </>}
  </AccountShell>;
}

export function JobPackagePayment({ id }: { id: string }) {
  const { order, busy, notice, watchPayment, pay, reconcile } =
    useRazorpayOrder<JobPackageOrder>(`${orders}/${id}`, (value) => value.pricing.title);
  return <AccountShell title="Job application package payment">
    <JobNavigation />
    {notice && <Notice {...notice} />}
    {!order && !notice && <p role="status">Loading your package order…</p>}
    {order && <>
      <section className={jobPanel}>
        <h2 className="text-lg font-semibold">{order.pricing.title}</h2>
        <p>{packageTerms({ ...order.pricing, pricePaise: order.pricing.totalPaise })}</p>
        <p>{orderStatus(order)}{order.mode === "test" && " · Test mode"}</p>
        {order.expiresAt && <p>Valid until {formatDate(order.expiresAt)}</p>}
        {order.receipt && <p>Payment reference {order.receipt.paymentId}</p>}
      </section>
      {watchPayment && <p role="status">Waiting for Razorpay to confirm payment.</p>}
      <div className="flex flex-wrap gap-4">
        {order.canPay && !watchPayment && <button className={buttonClass} type="button" disabled={busy} onClick={() => void pay()}>Pay with Razorpay</button>}
        <button className={linkClass} type="button" disabled={busy} onClick={() => void reconcile()}>Check payment status</button>
        {order.canApply && <Link className={buttonClass} href={`${jobRoot}/my/new/${order.id}`}>Start an application</Link>}
      </div>
    </>}
  </AccountShell>;
}

export function MyJobApplicationHistory() {
  const { data, error } = useAccountData(useCallback(() => accountGet<MyJobApplications>(mine), []));
  return <AccountShell title="My job applications" wide>
    <JobNavigation />
    {error && <Notice message={error} error />}
    {!data && !error && <p role="status">Loading your packages and applications…</p>}
    {data && <div className="grid items-start gap-5 sm:grid-cols-2">
      <section className={jobPanel}>
        <h2 className="text-lg font-semibold">Purchased packages</h2>
        {data.orders.length === 0 && <p>You have no package orders yet.</p>}
        <ul className="space-y-3">{data.orders.map((order) => <li className="space-y-2 border-t border-slate-200 pt-3" key={order.id}>
          <Link className={linkClass} href={orderUrl(order.id)}>{order.pricing.title}</Link>
          <p>{orderStatus(order)}</p>
          {order.receipt && <p>{order.remaining === null ? "Unlimited company applications" : `${order.remaining} credits remaining`}</p>}
          {order.expiresAt && <p>Valid until {formatDate(order.expiresAt)}</p>}
          {order.canApply && <Link className={linkClass} href={`${jobRoot}/my/new/${order.id}`}>Start an application</Link>}
        </li>)}</ul>
      </section>
      <section className={jobPanel}>
        <h2 className="text-lg font-semibold">Applications</h2>
        {data.applications.length === 0 && <p>You have no job applications yet.</p>}
        <ul className="space-y-3">{data.applications.map((application) => <li className="space-y-2 border-t border-slate-200 pt-3" key={application.id}>
          <Link className={linkClass} href={`${jobRoot}/my/${application.id}`}>{application.company} · {application.role}</Link>
          <p>{jobStatus[application.status]}</p>
        </li>)}</ul>
      </section>
    </div>}
  </AccountShell>;
}

export function SubmitJobApplication({ orderId }: { orderId: string }) {
  const { data, error } = useAccountData(useCallback(async () => {
    const [order, resumes] = await Promise.all([
      accountGet<JobPackageOrder>(`${orders}/${orderId}`), accountGet<ResumeSummary[]>("/resumes"),
    ]);
    return { order, resumes };
  }, [orderId]));
  const { busy, notice, run } = useAccountAction();
  const [resumeId, setResumeId] = useState("");
  const [preview, setPreview] = useState<Resume>();
  const [previewError, setPreviewError] = useState("");
  const router = useRouter();
  useEffect(() => {
    if (!resumeId) return;
    let current = true;
    accountGet<Resume>(`/resumes/${resumeId}`).then((resume) => { if (current) setPreview(resume); })
      .catch((cause: unknown) => { if (current) setPreviewError(errorMessage(cause)); });
    return () => { current = false; };
  }, [resumeId]);
  return <AccountShell title="Submit a job application">
    <JobNavigation />
    {error && <Notice message={error} error />}
    {notice && <Notice {...notice} />}
    {!data && !error && <p role="status">Loading your package and resumes…</p>}
    {data && !data.order.canApply && <Notice message="This order has no available application credits or has expired." error />}
    {data?.order.canApply && (data.resumes.length ? <form className="space-y-4" onSubmit={(event) => {
      const input = formValues(event);
      if (preview?.id !== resumeId || input.consent !== "on") return;
      void run(async () => {
        const submitted = await accountMutation<JobApplication>(`${jobRoot}/requests`, {
          orderId, resumeId, resumeRevision: preview.revision, company: input.company, role: input.role, consent: jobResumeConsentVersion,
        });
        router.push(`${jobRoot}/my/${submitted.id}`);
      });
    }}>
      <label className="block">Company<input name="company" className={fieldClass} required maxLength={160} /></label>
      <label className="block">Role<input name="role" className={fieldClass} required maxLength={160} /></label>
      <label className="block">Saved resume<select className={fieldClass} required value={resumeId} onChange={(event) => {
        setPreview(undefined);
        setPreviewError("");
        setResumeId(event.target.value);
      }}>
        <option value="">Choose a resume</option>
        {data.resumes.map((resume) => <option key={resume.id} value={resume.id}>{resume.title}</option>)}
      </select></label>
      {previewError && <Notice message={previewError} error />}
      {resumeId && !preview && !previewError && <p role="status">Loading the selected resume…</p>}
      {preview && <details><summary className={linkClass}>Preview selected resume</summary><ResumePreview draft={preview} /></details>}
      <label className="flex items-start gap-2"><input name="consent" type="checkbox" className="mt-1" required />
        <span>I authorize The Ideal Guru staff to use this copy of my resume and share it with the named company for this role.</span>
      </label>
      <button className={buttonClass} type="submit" disabled={busy || !preview}>Submit application</button>
    </form> : <p><Link className={linkClass} href="/resumes">Create a resume</Link> before submitting your application.</p>)}
  </AccountShell>;
}

export function JobApplicationDetail({ id }: { id: string }) {
  const path = `${mine}/${id}`;
  const { data, error, refresh } = useAccountData(useCallback(() => accountGet<JobApplication>(path), [path]));
  const { busy, notice, run } = useAccountAction(refresh);
  const [confirm, setConfirm] = useState(false);
  const closed = data?.status === "accepted" || data?.status === "rejected";
  return <AccountShell title={data ? `${data.company} · ${data.role}` : "Job application"}>
    <JobNavigation />
    {error && <Notice message={error} error />}
    {notice && <Notice {...notice} />}
    {!data && !error && <p role="status">Loading your application…</p>}
    {data && <>
      <p className="font-semibold">{jobStatus[data.status]}</p>
      <p>Submitted resume · {data.resumeTitle}</p>
      <p>{data.consentActive ? "Resume sharing authorized for this application." : "Resume sharing has ended."}</p>
      <JobTimeline application={data} />
      {data.consentActive && (confirm ? <div className={jobPanel}>
        <p>{closed ? "End further access to the resume through this application?" : "Withdraw and end further access to the resume through this application?"}</p>
        <div className="flex flex-wrap gap-4">
          <button className={buttonClass} type="button" disabled={busy} onClick={() => void run(async () => {
            await accountMutation(`${path}/withdraw`, {});
            setConfirm(false);
          }, closed ? "Resume sharing revoked." : "Application withdrawn.")}>Confirm {closed ? "revocation" : "withdrawal"}</button>
          <button className={linkClass} type="button" disabled={busy} onClick={() => setConfirm(false)}>Go back</button>
        </div>
      </div> : <button className={linkClass} type="button" onClick={() => setConfirm(true)}>
        {closed ? "Revoke resume sharing" : "Withdraw application"}
      </button>)}
    </>}
  </AccountShell>;
}
