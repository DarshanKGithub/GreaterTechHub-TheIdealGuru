"use client";

import { visaDocumentTypes, visaMaxDocumentBytes, type VisaCase, type VisaDocumentIntent, type VisaOffering, type VisaOrder } from "@tig/contracts";
import Link from "@/components/site-link";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { AccountShell, buttonClass, fieldClass, linkClass, Notice } from "@/components/account-ui";
import { orderStatus } from "@/features/membership/payment-ui";
import { useRazorpayOrder } from "@/features/payments/use-razorpay-order";
import { useAccountAction, useAccountData, formValues } from "@/lib/account-workflow";
import { accountGet, accountMutation, accountUpload, ApiRequestError, publicGet } from "@/lib/auth-api";
import { downloadVisaDocument, VisaChecklist, visaMine, VisaNavigation, visaPanel, visaPath, VisaQuotePanel, visaRupees, visaStatus, VisaTimeline } from "./ui";

const orderPage = (id: string) => `${visaPath}/orders/${id}`;

export function VisaCatalog() {
  const { data, error } = useAccountData(useCallback(() => publicGet<VisaOffering[]>(visaPath), []));
  const [country, setCountry] = useState("");
  const countries = [...new Set(data?.map((item) => item.country))];
  const visible = data?.filter((item) => !country || item.country === country);
  return <AccountShell title="Education Visa" wide intro={{ description: "Explore published visa destinations and see what each application requires.", photo: "readingRoom" }}>
    <VisaNavigation />
    {error && <Notice message={error} error />}
    {!data && !error && <p role="status">Loading visa destinations…</p>}
    {countries.length > 0 && <label className="block max-w-xs">Country<select className={fieldClass} value={country} onChange={(event) => setCountry(event.target.value)}>
      <option value="">All countries</option>
      {countries.map((value) => <option key={value} value={value}>{value}</option>)}
    </select></label>}
    {visible?.length === 0 && <p>No published visa destinations.</p>}
    <ul className="grid gap-4 sm:grid-cols-2">{visible?.map((offering) => <li key={offering.id} className={visaPanel}>
      <Link className={linkClass} href={`${visaPath}/${offering.id}`}>{offering.country} · {offering.title}</Link>
      <p className="break-words">{offering.description}</p>
    </li>)}</ul>
  </AccountShell>;
}

export function VisaOfferingDetail({ id }: { id: string }) {
  const { data, error } = useAccountData(useCallback(() => publicGet<VisaOffering>(`${visaPath}/${id}`), [id]));
  const { busy, notice, run } = useAccountAction();
  const [signIn, setSignIn] = useState(false);
  const router = useRouter();
  return <AccountShell title={data ? `${data.country} · ${data.title}` : "Education visa destination"}>
    <VisaNavigation />
    {error && <Notice message={error} error />}
    {notice && <Notice {...notice} />}
    {signIn && <Link className={linkClass} href="/login">Sign in to request a visa quote</Link>}
    {!data && !error && <p role="status">Loading destination…</p>}
    {data && <>
      <p className="break-words whitespace-pre-wrap">{data.description}</p>
      <p>Staff prepare a service quote for your destination before payment.</p>
      <section className={visaPanel}>
        <h2 className="text-lg font-semibold">Document checklist</h2>
        <ul className="space-y-2">{data.checklist.map(({ label, required }) => <li key={label}>{label} · {required ? "Required" : "Optional"}</li>)}</ul>
      </section>
      <button className={buttonClass} type="button" disabled={busy} onClick={() => void run(async () => {
        try {
          const record = await accountMutation<VisaCase>(`${visaPath}/requests`, { offeringId: id });
          router.push(`${visaPath}/my/${record.id}`);
        } catch (cause) {
          if (cause instanceof ApiRequestError && cause.status === 401) setSignIn(true);
          throw cause;
        }
      })}>Request a visa quote</button>
    </>}
  </AccountShell>;
}

export function MyVisaCases() {
  const { data, error } = useAccountData(useCallback(() => accountGet<VisaCase[]>(visaMine), []));
  return <AccountShell title="My visa cases">
    <VisaNavigation />
    {error && <Notice message={error} error />}
    {!data && !error && <p role="status">Loading your visa cases…</p>}
    {data?.length === 0 && <p>You have no visa cases.</p>}
    <ul className="space-y-3">{data?.map((record) => <li key={record.id} className={visaPanel}>
      <Link className={linkClass} href={`${visaPath}/my/${record.id}`}>{record.country} · {record.title}</Link>
      <p>{visaStatus[record.status]}</p>
    </li>)}</ul>
  </AccountShell>;
}

export function VisaCaseDetail({ id }: { id: string }) {
  const path = `${visaMine}/${id}`;
  const { data, error, refresh } = useAccountData(useCallback(() => accountGet<VisaCase>(path), [path]));
  const { busy, notice, run } = useAccountAction(refresh);
  const [confirm, setConfirm] = useState(false);
  const router = useRouter();
  const quote = data?.quote;
  const olderOrders = data?.payments.filter((payment) => payment.quoteId !== quote?.id);
  return <AccountShell title={data ? `${data.country} · ${data.title}` : "Education visa case"}>
    <VisaNavigation />
    {error && <Notice message={error} error />}
    {notice && <Notice {...notice} />}
    {!data && !error && <p role="status">Loading your visa case…</p>}
    {data && <>
      <p className="font-semibold">{visaStatus[data.status]}</p>
      <VisaQuotePanel record={data}>
        {quote?.orderId ? <Link className={linkClass} href={orderPage(quote.orderId)}>View visa payment</Link>
          : data.canAcceptQuote && quote && <button className={buttonClass} type="button" disabled={busy} onClick={() => void run(async () => {
            const order = await accountMutation<VisaOrder>("/visa-orders", { caseId: id, quoteId: quote.id });
            router.push(orderPage(order.id));
          })}>Accept quote and continue to payment</button>}
      </VisaQuotePanel>
      {olderOrders && olderOrders.length > 0 && <section className={visaPanel}>
        <h2 className="text-lg font-semibold">Previous visa payments</h2>
        <ul className="space-y-2">{olderOrders.map((payment) => <li key={payment.orderId}>
          <Link className={linkClass} href={orderPage(payment.orderId)}>{visaRupees(payment.amountPaise)} · {orderStatus(payment)}</Link>
        </li>)}</ul>
      </section>}
      {data.canUpload && <p>Upload PDF, PNG, or JPEG documents up to 5 MB each.</p>}
      <VisaChecklist record={data} actions={(item) => <>
        {item.document && <button className={linkClass} type="button" disabled={busy}
          onClick={() => void run(() => downloadVisaDocument(item))}>Download {item.label}</button>}
        {data.canUpload && item.status !== "accepted" && <form className="space-y-2" onSubmit={(event) => {
          const { file } = formValues(event);
          void run(async () => {
            if (!(file instanceof File) || !file.size || file.size > visaMaxDocumentBytes || !visaDocumentTypes.some((type) => type === file.type)) {
              throw new ApiRequestError(415, "VISA_DOCUMENT_TYPE", "Choose a PDF, PNG, or JPEG file of up to 5 MB.");
            }
            const intent = await accountMutation<VisaDocumentIntent>("/documents/upload-intents", { itemId: item.id });
            await accountUpload(intent.path, file);
          }, "Document uploaded for review.", event.currentTarget);
        }}>
          <label className="block">File for {item.label}
            <input name="file" type="file" accept={visaDocumentTypes.join(",")} className={fieldClass} required />
          </label>
          <button className={buttonClass} type="submit" disabled={busy}>Upload {item.label}</button>
        </form>}
      </>} />
      <VisaTimeline record={data} />
      {data.canCancel && (confirm ? <div className={visaPanel}>
        <p>Cancel this visa service case? Captured payments go to staff refund review.</p>
        <div className="flex flex-wrap gap-4">
          <button className={buttonClass} type="button" disabled={busy} onClick={() => void run(async () => {
            await accountMutation(`${path}/cancel`, {});
            setConfirm(false);
          }, "Case cancelled.")}>Confirm cancellation</button>
          <button className={linkClass} type="button" disabled={busy} onClick={() => setConfirm(false)}>Keep case</button>
        </div>
      </div> : <button className={linkClass} type="button" onClick={() => setConfirm(true)}>Cancel case</button>)}
    </>}
  </AccountShell>;
}

export function VisaPayment({ id }: { id: string }) {
  const { order, busy, notice, watchPayment, pay, reconcile } =
    useRazorpayOrder<VisaOrder>(`/visa-orders/${id}`, (value) => value.pricing.title);
  return <AccountShell title="Education visa payment">
    <VisaNavigation />
    {notice && <Notice {...notice} />}
    {!order && !notice && <p role="status">Loading visa payment…</p>}
    {order && <>
      <section className={visaPanel}>
        <h2 className="text-lg font-semibold">{order.pricing.title}</h2>
        <p>{visaRupees(order.pricing.totalPaise)} · {orderStatus(order)}{order.mode === "test" && " · Test mode"}</p>
        {order.receipt && <p>Payment reference {order.receipt.paymentId}</p>}
        {order.refundedPaise > 0 && <p>Refunded {visaRupees(order.refundedPaise)}</p>}
      </section>
      {watchPayment && <p role="status">Waiting for Razorpay to confirm payment.</p>}
      <div className="flex flex-wrap gap-4">
        {order.canPay && !watchPayment && <button className={buttonClass} type="button" disabled={busy} onClick={() => void pay()}>Pay with Razorpay</button>}
        <button className={linkClass} type="button" disabled={busy} onClick={() => void reconcile()}>Check payment status</button>
        <Link className={linkClass} href={`${visaPath}/my/${order.caseId}`}>View visa case</Link>
      </div>
    </>}
  </AccountShell>;
}
