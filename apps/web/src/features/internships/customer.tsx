"use client";

import { type InternshipApplication, type InternshipListing, type InternshipOrder, type InternshipProgress } from "@tig/contracts";
import Link from "@/components/site-link";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { AccountShell, buttonClass, fieldClass, linkClass, Notice } from "@/components/account-ui";
import { rupees } from "@/features/membership/labels";
import { orderStatus } from "@/features/membership/payment-ui";
import { useRazorpayOrder } from "@/features/payments/use-razorpay-order";
import { accountGet, accountMutation, ApiRequestError, publicGet } from "@/lib/auth-api";
import { Attendance, internshipDeadline, InternshipNav, internshipPanel, internshipStatus, optionLabel,
  Placement, useInternshipAction, useInternshipData, values } from "./ui";

const catalog = "/internships";
const mine = "/me/internships";

export function InternshipCatalog() {
  const { data, error } = useInternshipData(useCallback(() => publicGet<InternshipListing[]>(catalog), []));
  const [host, setHost] = useState("");
  const visible = data?.filter((listing) => !host || listing.option.startsWith(host));
  return <AccountShell title="Internships" wide intro={{ description: "Browse verified internship listings and compare deadlines and host types.", photo: "workspace" }}>
    <InternshipNav />
    <label className="block max-w-xs">Host type<select className={fieldClass} value={host} onChange={(event) => setHost(event.target.value)}>
      <option value="">All hosts</option><option value="institute">Institute</option><option value="company">Company</option>
    </select></label>
    {error && <Notice message={error} error />}
    {!data && !error && <p role="status">Loading internships…</p>}
    {visible?.length === 0 && <p>No published listings match this selection.</p>}
    <ul className="grid gap-4 sm:grid-cols-2">
      {visible?.map((listing) => <li key={listing.id} className={internshipPanel}>
        <h2 className="text-lg font-semibold"><Link className={linkClass} href={`${catalog}/${listing.id}`}>{listing.title}</Link></h2>
        <p>{listing.organization} · Verified listing</p>
        <p>{optionLabel(listing.option)}</p>
        <p>Application deadline · {internshipDeadline(listing.deadline)}</p>
      </li>)}
    </ul>
  </AccountShell>;
}

export function InternshipDetail({ id }: { id: string }) {
  const { data, error } = useInternshipData(useCallback(() => publicGet<InternshipListing>(`${catalog}/${id}`), [id]));
  const router = useRouter();
  const { busy, notice, run } = useInternshipAction();
  const [login, setLogin] = useState(false);
  const [viewedAt] = useState(() => Date.now());
  return <AccountShell title={data?.title ?? "Internship listing"}>
    <InternshipNav />
    {error && <Notice message={error} error />}
    {!data && !error && <p role="status">Loading internship…</p>}
    {data && <>
      <p>{data.organization} · Verified listing</p>
      <p className="font-semibold">{optionLabel(data.option)}</p>
      <p className="break-words whitespace-pre-wrap">{data.description}</p>
      <section className={internshipPanel}>
        <h2 className="text-lg font-semibold">Eligibility and application</h2>
        <p className="break-words whitespace-pre-wrap">{data.eligibility}</p>
        <p>Application deadline · {internshipDeadline(data.deadline)}</p>
        <p>You can pay after staff approve your application.</p>
        {notice && <Notice {...notice} />}
        {login && <Link className={linkClass} href="/login">Sign in to apply</Link>}
        {Date.parse(data.deadline) <= viewedAt ? <p>Applications have closed.</p> : <form className="space-y-3" onSubmit={(event) => {
          const input = values(event);
          void run(async () => {
            setLogin(false);
            try {
              const application = await accountMutation<InternshipApplication>(`${catalog}/requests`, {
                listingId: id, statement: input.statement, confirmsEligibility: input.eligibility === "on",
              });
              router.push(`${catalog}/my/${application.id}`);
            } catch (cause) {
              if (cause instanceof ApiRequestError && cause.status === 401) setLogin(true);
              throw cause;
            }
          });
        }}>
          <label className="block">Application statement<textarea name="statement" className={fieldClass} minLength={10} maxLength={2000} required /></label>
          <label className="flex items-center gap-2"><input name="eligibility" type="checkbox" required />I meet the listed eligibility criteria</label>
          <button className={buttonClass} type="submit" disabled={busy}>Submit application</button>
        </form>}
      </section>
    </>}
  </AccountShell>;
}

export function MyInternships() {
  const { data, error } = useInternshipData(useCallback(() => accountGet<InternshipApplication[]>(mine), []));
  return <AccountShell title="My internships">
    <InternshipNav />
    {error && <Notice message={error} error />}
    {!data && !error && <p role="status">Loading internship applications…</p>}
    {data?.length === 0 && <p>You have no internship applications.</p>}
    <ul className="space-y-3">{data?.map((application) => <li key={application.id} className={internshipPanel}>
      <h2 className="text-lg font-semibold">
        <Link href={`${catalog}/my/${application.id}`} className={linkClass}>{application.title}</Link>
      </h2>
      <p>{application.organization} · {internshipStatus[application.status]}</p>
    </li>)}</ul>
  </AccountShell>;
}

function StudentProgress({ id, canSubmit }: { id: string; canSubmit: boolean }) {
  const path = `${mine}/${id}`;
  const { data, refresh, error } = useInternshipData(useCallback(() => accountGet<InternshipProgress>(`${path}/progress`), [path]));
  const { busy, notice, run } = useInternshipAction(refresh);
  return <>
    {error && <Notice message={error} error />}
    {notice && <Notice {...notice} />}
    {!data && !error && <p role="status">Loading attendance and assignments…</p>}
    {data && <>
      <Attendance progress={data} />
      <section className={internshipPanel}>
        <h2 className="text-lg font-semibold">Assignments</h2>
        {data.assignments.length === 0 && <p>No assignments yet.</p>}
        {data.assignments.map((assignment) => <article className="space-y-2 border-t border-slate-200 pt-3" key={assignment.id}>
          <h3 className="font-semibold">{assignment.title}</h3>
          <p className="break-words whitespace-pre-wrap">{assignment.instructions}</p>
          {assignment.reviewed ? <p>Accepted by staff</p> : assignment.submission && <p>Submitted for review</p>}
          {canSubmit && !assignment.reviewed ? <form onSubmit={(event) => {
            const input = values(event);
            void run(() => accountMutation(`${path}/assignments/${assignment.id}`, input, "PUT"), "Assignment submitted.");
          }}>
            <label className="block">Submission for {assignment.title}<textarea name="submission" className={fieldClass}
              defaultValue={assignment.submission ?? ""} maxLength={3000} required /></label>
            <button className={`${buttonClass} mt-2`} type="submit" disabled={busy}>Submit assignment</button>
          </form> : assignment.submission && <p className="break-words whitespace-pre-wrap">{assignment.submission}</p>}
        </article>)}
      </section>
    </>}
  </>;
}

export function MyInternship({ id }: { id: string }) {
  const path = `${mine}/${id}`;
  const { data, refresh, error } = useInternshipData(useCallback(() => accountGet<InternshipApplication>(path), [path]));
  const { busy, notice, run } = useInternshipAction(refresh);
  const [confirm, setConfirm] = useState(false);
  const router = useRouter();
  return <AccountShell title={data?.title ?? "Internship application"}>
    <InternshipNav />
    {error && <Notice message={error} error />}
    {notice && <Notice {...notice} />}
    {!data && !error && <p role="status">Loading your application…</p>}
    {data && <>
      <p className="font-semibold">{internshipStatus[data.status]}</p>
      <p>{data.organization} · {optionLabel(data.option)}</p>
      {data.orderId ? <Link className={linkClass} href={`${catalog}/orders/${data.orderId}`}>View internship payment</Link>
        : data.canPay && <button className={buttonClass} type="button" disabled={busy} onClick={() => void run(async () => {
          const order = await accountMutation<InternshipOrder>("/internship-orders", { applicationId: id });
          router.push(`${catalog}/orders/${order.id}`);
        })}>Continue to payment</button>}
      {data.status === "active" && !data.placement && <p>Staff will assign your placement.</p>}
      {data.placement && <><Placement placement={data.placement} /><StudentProgress id={id} canSubmit={data.status === "active"} /></>}
      {["submitted", "approved", "active"].includes(data.status) && (confirm ? <div className={internshipPanel}>
        <p>Withdraw from this internship? Any captured payment will be sent for refund review.</p>
        <div className="flex flex-wrap gap-4">
          <button className={buttonClass} type="button" disabled={busy} onClick={() => void run(async () => {
            await accountMutation(`${path}/withdraw`, {});
            setConfirm(false);
          }, "Application withdrawn.")}>Confirm withdrawal</button>
          <button className={linkClass} type="button" onClick={() => setConfirm(false)}>Keep application</button>
        </div>
      </div> : <p><button className={linkClass} type="button" onClick={() => setConfirm(true)}>Withdraw application</button></p>)}
    </>}
  </AccountShell>;
}

export function InternshipPayment({ id }: { id: string }) {
  const { order, busy, notice, watchPayment, pay, reconcile } =
    useRazorpayOrder<InternshipOrder>(`/internship-orders/${id}`, (value) => value.pricing.title);
  return <AccountShell title="Internship payment">
    <InternshipNav />
    {notice && <Notice {...notice} />}
    {!order && !notice && <p role="status">Loading internship payment…</p>}
    {order && <>
      <div className={internshipPanel}>
        <h2 className="text-lg font-semibold">{order.pricing.title}</h2>
        <p>{rupees(order.pricing.totalPaise)} · {orderStatus(order)}{order.mode === "test" && " · Test mode"}</p>
        {order.receipt && <p>Payment reference {order.receipt.paymentId}</p>}
        {order.refundedPaise > 0 && <p>Refunded {rupees(order.refundedPaise)}</p>}
      </div>
      {watchPayment && <p role="status">Waiting for Razorpay to confirm payment.</p>}
      <div className="flex flex-wrap gap-4">
        {order.status === "pending" && order.application.canPay && !watchPayment &&
          <button className={buttonClass} type="button" disabled={busy} onClick={() => void pay()}>Pay with Razorpay</button>}
        <button className={linkClass} type="button" disabled={busy} onClick={() => void reconcile()}>Check payment status</button>
        <Link className={linkClass} href={`${catalog}/my/${order.application.id}`}>View internship application</Link>
      </div>
    </>}
  </AccountShell>;
}
