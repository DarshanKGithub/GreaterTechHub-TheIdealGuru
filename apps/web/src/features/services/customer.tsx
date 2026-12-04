"use client";

import {
  eventServiceFeePaise, hospitalDiscountPercent, serviceDefinition,
  type ServiceKind, type ServiceOffer, type ServiceOffering, type ServiceOrder, type ServiceRequest, type ServiceSession,
} from "@tig/contracts";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { AccountShell, buttonClass, fieldClass, linkClass, Notice, servicePanelClass } from "@/components/account-ui";
import Link from "@/components/site-link";
import { WorkspaceState } from "@/components/workspace-state";
import { useRazorpayOrder } from "@/features/payments/use-razorpay-order";
import { accountGet, accountMutation, ApiRequestError, errorMessage, publicGet } from "@/lib/auth-api";
import { publicServiceGroups } from "@/lib/public-destinations";
import { AddToCart } from "./cart";

export const serviceMoney = (paise: number) => (paise / 100).toLocaleString("en-IN", { currency: "INR", style: "currency", maximumFractionDigits: 2 });
export const serviceDate = (value: string) => new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata",
}).format(new Date(value));
export const requestStatus = (value: ServiceRequest["status"]) => ({
  requested: "Awaiting quote", quoted: "Quote available", held: "Awaiting payment", active: "Confirmed",
  completed: "Completed", shipped: "Shipped", return_requested: "Return requested", cancelled: "Cancelled", refunded: "Refunded",
})[value];

function useServiceData<T>(path: string, privateData = false) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState("");
  const router = useRouter();
  useEffect(() => {
    let active = true;
    (privateData ? accountGet<T>(path) : publicGet<T>(path)).then((result) => { if (active) setData(result); })
      .catch((cause: unknown) => {
        if (!active) return;
        if (cause instanceof ApiRequestError && cause.status === 401) router.replace("/login");
        else setError(errorMessage(cause));
      });
    return () => { active = false; };
  }, [path, privateData, router]);
  return { data, setData, error };
}

function ServiceLinks() {
  return <nav className="flex flex-wrap gap-4" aria-label="Service pages">
    <Link className={linkClass} href="/services">All services</Link>
    <Link className={linkClass} href="/services/offers">Offers</Link>
    <Link className={linkClass} href="/services/my">My service requests</Link>
  </nav>;
}

export function ServicesDirectory() {
  return <AccountShell title="Services" wide>
    <Link className={linkClass} href="/services/my">My service requests</Link>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {publicServiceGroups.map(({ label, links }) => <section className={servicePanelClass} key={label}>
        <h2 className="text-lg font-semibold">{label}</h2>
        <ul>{links.map(([name, href]) => <li key={href}>
          <Link className={`${linkClass} inline-flex min-h-11 items-center`} href={href}>{name}</Link>
        </li>)}</ul>
      </section>)}
    </div>
  </AccountShell>;
}

const listingPath = (offering: ServiceOffering) => `/services/${offering.kind}/${offering.id}`;

function OfferingPrice({ offering }: { offering: ServiceOffering }) {
  const { kind, basePaise } = offering;
  if (kind === "events") return <p>{serviceMoney(basePaise)} ticket + {serviceMoney(eventServiceFeePaise)} service charge per person</p>;
  if (serviceDefinition(kind).needsQuote) return <p>{serviceMoney(basePaise)} base fee. Additional charges are disclosed in your quote.</p>;
  return <p>{serviceMoney(basePaise)}{kind === "hospitals" ? " per year" : ""}</p>;
}

export function ServiceCatalog({ kind }: { kind: ServiceKind }) {
  const { data, error } = useServiceData<ServiceOffering[]>(`/services/catalog/${kind}`);
  const definition = serviceDefinition(kind);
  return <AccountShell title={definition.title} wide>
    <ServiceLinks />
    {kind === "product-selling" && <Link className={linkClass} href="/services/cart">View cart</Link>}
    {error ? <Notice message={error} error /> : !data ? <p role="status">Loading listings…</p>
      : data.length === 0 ? <WorkspaceState compact title="No listings are available" description="Published listings will appear here." />
        : <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {data.map((offering) => <article key={offering.id} className={servicePanelClass}>
            <h2 className="text-lg font-semibold"><Link className={linkClass} href={listingPath(offering)}>{offering.title}</Link></h2>
            <p>{definition.options[offering.option].label}</p>
            <OfferingPrice offering={offering} />
            {offering.location && <p>{offering.location}</p>}
            {offering.startsAt && <time dateTime={offering.startsAt}>{serviceDate(offering.startsAt)} IST</time>}
          </article>)}
        </div>}
  </AccountShell>;
}

function Sessions({ id }: { id: string }) {
  const { data, error } = useServiceData<ServiceSession[]>(`/services/schedule/${id}`);
  return <section className={servicePanelClass}>
    <h2 className="text-lg font-semibold">Upcoming sessions</h2>
    {error ? <Notice message={error} error /> : data?.length ? <ul className="space-y-2">{data.map((session) =>
      <li key={session.id}><time dateTime={session.startsAt}>{serviceDate(session.startsAt)} IST</time> · {session.location}</li>)}</ul>
      : <p>{data ? "No sessions are currently scheduled." : "Loading sessions…"}</p>}
  </section>;
}

function RequestForm({ offering }: { offering: ServiceOffering }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [requiresSignIn, setRequiresSignIn] = useState(false);
  const { kind } = offering;
  const quote = serviceDefinition(kind).needsQuote;
  const consent = ["medical-counselling", "healing-and-mental-health", "bank-loans"].includes(kind);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const values = new FormData(event.currentTarget);
    const value = (name: string) => values.get(name) || undefined;
    try {
      await accountMutation("/me/services", {
        offeringId: offering.id, quantity: Number(value("quantity") ?? 1), consent: Boolean(value("consent")),
        from: value("from"), destination: value("destination"), startsOn: value("startsOn"), endsOn: value("endsOn"),
        guests: value("guests") ? Number(value("guests")) : undefined,
      });
      router.push("/services/my");
    } catch (cause) {
      setRequiresSignIn(cause instanceof ApiRequestError && cause.status === 401);
      setError(errorMessage(cause));
    } finally { setBusy(false); }
  }

  return <form onSubmit={submit} className={servicePanelClass}>
    <h2 className="text-lg font-semibold">{quote ? "Request a quote" : "Request this service"}</h2>
    <fieldset className="space-y-3" disabled={busy}>
      {kind === "events" && <label className="block">Tickets
        <input className={fieldClass} type="number" min={1} max={Math.min(offering.capacity ?? 20, 20)} name="quantity" defaultValue={1} required />
      </label>}
      {kind === "travel" && <>
        <label className="block">Pickup point<input className={fieldClass} name="from" maxLength={180} required /></label>
        <label className="block">Destination<input className={fieldClass} name="destination" maxLength={180} required /></label>
      </>}
      {(kind === "travel" || kind === "hotels") && <>
        <label className="block">{kind === "travel" ? "Travel date" : "Check-in date"}<input className={fieldClass} type="date" name="startsOn" required /></label>
        {kind === "hotels" && <label className="block">Check-out date<input className={fieldClass} type="date" name="endsOn" required /></label>}
        <label className="block">{kind === "travel" ? "Travellers" : "Guests"}<input className={fieldClass} type="number" min={1} max={40} name="guests" defaultValue={1} required /></label>
      </>}
      {consent && <label className="flex items-start gap-2"><input className="mt-1" name="consent" type="checkbox" required />
        {kind === "bank-loans"
          ? "I consent to this lender referral. I’ll submit any required documents through the lender’s secure portal."
          : "I consent to the use of my account and booking details to arrange this appointment or service."}
      </label>}
      {offering.capacity === 0 ? <p>Currently out of stock.</p> : <button className={buttonClass}>{busy ? "Submitting…" : quote ? "Request quote" : "Continue"}</button>}
    </fieldset>
    {error && <Notice message={error} error />}
    {requiresSignIn && <Link className={linkClass} href="/login">Sign in to continue</Link>}
  </form>;
}

export function ServiceDetail({ kind, id }: { kind: ServiceKind; id: string }) {
  const { data: offering, error } = useServiceData<ServiceOffering>(`/services/catalog/${kind}/${id}`);
  return <AccountShell title={offering?.title ?? serviceDefinition(kind).title}>
    <Link className={linkClass} href={`/services/${kind}`}>Back to {serviceDefinition(kind).title}</Link>
    {(kind === "medical-counselling" || kind === "healing-and-mental-health") &&
      <p>For urgent assistance in India, use the <a className={linkClass}
        href="https://www.mha.gov.in/emergency-response-support-system-erss">national emergency response service</a>.</p>}
    {error && <Notice message={error} error />}
    {!offering && !error && <p role="status">Loading listing…</p>}
    {offering && <>
      <section className={servicePanelClass} aria-label="Listing details">
        <p className="whitespace-pre-wrap">{offering.description}</p>
        <OfferingPrice offering={offering} />
        {offering.partner && <p>Provider: {offering.partner}</p>}
        {offering.location && <p>{offering.location}</p>}
        {offering.startsAt && <time dateTime={offering.startsAt}>{serviceDate(offering.startsAt)} IST</time>}
        {offering.durationDays && <p>{offering.durationDays} days</p>}
        {offering.sku && <p>SKU {offering.sku}</p>}
        {kind === "hospitals" && <p>{hospitalDiscountPercent}% off eligible treatment with this partner.</p>}
        {kind === "bank-loans" && <p>The lender reviews your documents and makes the loan decision.</p>}
      </section>
      {(kind === "yoga-and-meditation" || kind === "healing-and-mental-health") && <Sessions id={id} />}
      {kind === "product-selling" ? <AddToCart offering={offering} /> : <RequestForm offering={offering} />}
    </>}
  </AccountShell>;
}

export function PublicOffers() {
  const { data, error } = useServiceData<ServiceOffer[]>("/services/promotions");
  return <AccountShell title="Offers" wide>
    <ServiceLinks />
    {error ? <Notice message={error} error /> : !data ? <p role="status">Loading offers…</p>
      : !data.length ? <WorkspaceState compact title="No active offers" description="Available promotions will appear here." />
        : <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{data.map((offer) => <article key={offer.id} className={servicePanelClass}>
          <h2 className="text-lg font-semibold">{offer.title}</h2>
          <p>{offer.description}</p>
          <p><strong>{offer.percent}% off the base price</strong> with code <code>{offer.code}</code>.</p>
          <p>Ends <time dateTime={offer.expiresAt}>{serviceDate(offer.expiresAt)} IST</time></p>
          <Link className={linkClass} href={`/services/${offer.kind}`}>{serviceDefinition(offer.kind).title}</Link>
        </article>)}</div>}
  </AccountShell>;
}

function RequestCard({ request, onChange }: { request: ServiceRequest; onChange: (request: ServiceRequest) => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { quote, status, orderId } = request;
  const product = request.kind === "product-selling";
  const returnable = product && (status === "shipped" || status === "completed");
  const cancellable = ["requested", "quoted", "held", "active"].includes(status);

  async function accept(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!quote) return;
    const code = String(new FormData(event.currentTarget).get("code") ?? "").trim();
    setBusy(true);
    setError("");
    try {
      const result = await accountMutation<{ orderId: string }>(`/me/services/${request.id}/accept`, { revision: quote.revision, code: code || undefined });
      router.push(`/services/my/orders/${result.orderId}`);
    } catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(false); }
  }

  async function cancel() {
    setBusy(true);
    setError("");
    try { onChange(await accountMutation<ServiceRequest>(`/me/services/${request.id}/cancel`, {})); }
    catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(false); }
  }

  return <article className={servicePanelClass}>
    <h2 className="text-lg font-semibold">{request.title}</h2>
    <p>{serviceDefinition(request.kind).title} · {requestStatus(status)}</p>
    {request.quantity > 1 && <p>Quantity {request.quantity}</p>}
    {quote && <div className="space-y-1">
      <p>Base price {serviceMoney(request.basePaise)}</p>
      {quote.partnerPaise > 0 && <p>Partner cost {serviceMoney(quote.partnerPaise)}</p>}
      {quote.feePaise > 0 && <p>Service or platform fee {serviceMoney(quote.feePaise)}</p>}
      {quote.note && <p>{quote.note}</p>}
    </div>}
    {status === "quoted" && <form className="space-y-2" onSubmit={accept}>
      <label className="block">Offer code (optional)<input className={fieldClass} name="code" maxLength={24} /></label>
      <button className={buttonClass} disabled={busy}>Review checkout</button>
    </form>}
    {orderId && <p><Link className={linkClass} href={`/services/my/orders/${orderId}`}>View {status === "held" ? "checkout" : "order"}</Link></p>}
    {request.holdUntil && status === "held" && <p>Payment hold ends {serviceDate(request.holdUntil)} IST</p>}
    {request.validUntil && <p>Valid until {serviceDate(request.validUntil)} IST</p>}
    {request.kind === "events" && status === "active" && request.code && <div>
      <Image src={`/api/v1/me/services/${request.id}/ticket`} alt="Event ticket QR code" width={144} height={144} unoptimized />
      <p>Ticket code <code>{request.code}</code></p>
    </div>}
    {request.kind === "hospitals" && status === "active" && request.code && <p>Membership code <code>{request.code}</code></p>}
    {request.partnerUrl && <p><a className={linkClass} href={request.partnerUrl} target="_blank" rel="noreferrer">Open provider portal</a></p>}
    {request.tracking && <p>Shipping reference {request.tracking}</p>}
    {(cancellable || returnable) && <button className={linkClass} type="button" disabled={busy} onClick={cancel}>
      {returnable ? "Request return" : "Cancel request"}
    </button>}
    {error && <Notice message={error} error />}
  </article>;
}

export function MyServiceRequests() {
  const { data, setData, error } = useServiceData<ServiceRequest[]>("/me/services", true);
  return <AccountShell title="My service requests" wide>
    <ServiceLinks />
    {error ? <Notice message={error} error /> : !data ? <p role="status">Loading requests…</p>
      : !data.length ? <WorkspaceState compact title="No requests yet" description="Choose a listing from the service directory to get started." />
        : <div className="grid items-start gap-4 md:grid-cols-2">{data.map((item) => <RequestCard request={item} key={item.id}
          onChange={(updated) => setData((prior) => prior?.map((record) => record.id === updated.id ? updated : record))} />)}</div>}
  </AccountShell>;
}

const orderDescription = (order: ServiceOrder) => order.pricing.title;

export function ServiceCheckout({ id }: { id: string }) {
  const { order, busy, notice, watchPayment, pay, reconcile } =
    useRazorpayOrder<ServiceOrder>(`/service-orders/${id}`, orderDescription);
  return <AccountShell title={order?.pricing.title ?? "Service checkout"}>
    <Link className={linkClass} href="/services/my">My service requests</Link>
    {notice && <Notice {...notice} />}
    {!order && !notice && <p role="status">Loading checkout…</p>}
    {order && <div className={servicePanelClass}>
      <p>{requestStatus(order.serviceRequest.status)}{order.mode === "test" ? " · Test checkout" : ""}</p>
      <dl className="grid grid-cols-2 gap-2">
        <dt>Base price</dt><dd>{serviceMoney(order.pricing.basePaise)}</dd>
        {order.pricing.partnerPaise > 0 && <><dt>Partner cost</dt><dd>{serviceMoney(order.pricing.partnerPaise)}</dd></>}
        {order.pricing.feePaise > 0 && <><dt>Service or platform fee</dt><dd>{serviceMoney(order.pricing.feePaise)}</dd></>}
        {order.pricing.discountPaise > 0 && <><dt>Offer discount</dt><dd>−{serviceMoney(order.pricing.discountPaise)}</dd></>}
        <dt className="font-semibold">Total</dt><dd className="font-semibold">{serviceMoney(order.pricing.totalPaise)}</dd>
      </dl>
      {order.receipt && <p>Payment reference {order.receipt.paymentId}</p>}
      {order.refundedPaise > 0 && <p>Refunded {serviceMoney(order.refundedPaise)}</p>}
      {order.status === "refund_pending" && <p>Your payment is with the finance team for refund review.</p>}
      {watchPayment && <p role="status">Waiting for Razorpay to confirm payment.</p>}
      <div className="flex flex-wrap gap-4">
        {order.canPay && !watchPayment && <button className={buttonClass} disabled={busy} onClick={pay}>Pay with Razorpay</button>}
        {order.status === "pending" && <button className={linkClass} disabled={busy} onClick={reconcile}>Check payment status</button>}
      </div>
    </div>}
  </AccountShell>;
}
