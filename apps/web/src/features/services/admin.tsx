"use client";

import {
  serviceDefinition, serviceKinds,
  type ServiceKind, type ServiceOffer, type ServiceOffering, type ServiceRequest, type ServiceSession,
} from "@tig/contracts";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState, type FormEvent, type ReactNode } from "react";
import { buttonClass, fieldClass, linkClass, Notice } from "@/components/account-ui";
import { dashboardPanel } from "@/components/dashboard-ui";
import Link from "@/components/site-link";
import { WorkspaceState } from "@/components/workspace-state";
import { SuperAdminWorkspace } from "@/features/dashboards/super-admin-workspace";
import { accountGet, accountMutation, ApiRequestError, errorMessage } from "@/lib/auth-api";
import { requestStatus, serviceDate, serviceMoney } from "./customer";

const api = "/admin/services";
type Run = (work: () => Promise<unknown>, message: string) => Promise<boolean>;
const inputText = (data: FormData, name: string) => String(data.get(name) ?? "").trim() || undefined;
const paise = (value: FormDataEntryValue | null) => Math.round(100 * Number(value ?? 0));
const localTime = (value?: string) => value ? new Date(value).toISOString() : undefined;

function TextField({ label, name, required = true, type = "text", maxLength, children }: {
  label: string; name: string; required?: boolean; type?: string; maxLength?: number; children?: ReactNode;
}) {
  return <label className="block text-sm font-medium">{label}
    {children ?? <input className={fieldClass} name={name} type={type} maxLength={maxLength} required={required} />}
  </label>;
}

function MoneyField({ label, name, minimum = 0, value }: { label: string; name: string; minimum?: number; value?: number }) {
  return <TextField label={label} name={name}>
    <input className={fieldClass} type="number" name={name} min={minimum} max={500_000} step="0.01" defaultValue={value} required />
  </TextField>;
}

function KindSelect({ value, onChange, name = "kind" }: { value?: ServiceKind; onChange?: (kind: ServiceKind) => void; name?: string }) {
  const id = useId();
  return <div>
    <label className="block text-sm font-medium" htmlFor={id}>Service</label>
    <select id={id} className={fieldClass} name={name} value={value} onChange={onChange ? (event) => onChange(event.target.value as ServiceKind) : undefined}>
      {serviceKinds.map((kind) => <option key={kind} value={kind}>{serviceDefinition(kind).title}</option>)}
    </select>
  </div>;
}

function submitForm(event: FormEvent<HTMLFormElement>, run: Run, work: (fields: FormData) => Promise<unknown>, success: string, reset = false) {
  event.preventDefault();
  const form = event.currentTarget;
  const fields = new FormData(form);
  void run(() => work(fields), success).then((ok) => { if (ok && reset) form.reset(); });
}

function NewListing({ kind, busy, run }: { kind: ServiceKind; busy: boolean; run: Run }) {
  const { options, verifiedPartner } = serviceDefinition(kind);
  const [option, setOption] = useState(Object.keys(options)[0]);
  const timed = kind === "events" || kind === "medical-counselling";
  const product = kind === "product-selling";
  const loan = kind === "bank-loans";
  const unitPrice = options[option]?.pricePaise;

  return <form className={dashboardPanel} onSubmit={(event) => submitForm(event, run, (fields) => accountMutation(`${api}/catalog`, {
    kind, option, title: inputText(fields, "title"), description: inputText(fields, "description"),
    location: inputText(fields, "location"), partner: inputText(fields, "partner"), partnerVerified: fields.has("verified"),
    partnerUrl: inputText(fields, "partnerUrl"), startsAt: localTime(inputText(fields, "startsAt")),
    capacity: timed || product ? Number(fields.get("capacity")) : undefined,
    basePaise: unitPrice === undefined ? paise(fields.get("basePaise")) : undefined,
    sku: inputText(fields, "sku"), durationDays: fields.has("durationDays") ? Number(fields.get("durationDays")) : undefined,
  }), "Listing draft created.", true)}>
    <h2 className="mb-3 text-lg font-semibold">New {serviceDefinition(kind).title} listing</h2>
    <fieldset className="space-y-3" disabled={busy}>
      <label className="block text-sm font-medium">Option
        <select className={fieldClass} value={option} onChange={(event) => setOption(event.target.value)}>
          {Object.entries(options).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}
        </select>
      </label>
      <TextField label="Listing title" name="title" maxLength={120} />
      <TextField label="Description" name="description"><textarea className={fieldClass} name="description" rows={3} maxLength={2500} required /></TextField>
      {unitPrice === undefined ? <MoneyField label={kind === "events" ? "Ticket price (₹)" : "Price (₹)"} name="basePaise" minimum={1} />
        : <p className="text-sm">Base price {serviceMoney(unitPrice)}</p>}
      {(timed || kind === "hotels") && <TextField label={kind === "hotels" ? "City" : "Venue or online format"} name="location" maxLength={180} />}
      {timed && <TextField label="Starts at (local time)" type="datetime-local" name="startsAt" />}
      {(timed || product) && <TextField label={product ? "Stock quantity" : "Capacity"} name="capacity">
        <input className={fieldClass} type="number" name="capacity" min={1} max={kind === "medical-counselling" && option === "personal" ? 1 : 10000}
          defaultValue={kind === "medical-counselling" && option === "personal" ? 1 : undefined} required key={option} />
      </TextField>}
      {product && <TextField label="SKU" name="sku" maxLength={60} />}
      {verifiedPartner && <>
        <TextField label="Provider or partner name" name="partner" maxLength={180} />
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" name="verified" required />
          I verified this provider or partner and its authority to deliver this service.</label>
      </>}
      {loan && <TextField label="Lender secure document portal (HTTPS)" name="partnerUrl" type="url" maxLength={500} />}
      {(kind === "medical-counselling" || kind === "healing-and-mental-health") &&
        <TextField label="Private provider link (HTTPS, optional)" name="partnerUrl" type="url" maxLength={500} required={false} />}
      {kind === "healing-and-mental-health" && option === "custom" && <TextField label="Approved duration in days" name="durationDays">
        <input className={fieldClass} type="number" name="durationDays" min={1} max={365} required />
      </TextField>}
      <button className={buttonClass}>Create listing draft</button>
    </fieldset>
  </form>;
}

function ListingCard({ offering, busy, run }: { offering: ServiceOffering; busy: boolean; run: Run }) {
  const endpoint = `${api}/catalog/${offering.id}`;
  const schedule = ["yoga-and-meditation", "healing-and-mental-health"].includes(offering.kind);
  return <article className={`${dashboardPanel} space-y-3`}>
    <h3 className="text-base font-semibold">{offering.title}</h3>
    <p>{offering.status} · {serviceMoney(offering.basePaise)}{offering.startsAt && ` · ${serviceDate(offering.startsAt)} IST`}</p>
    <button className={linkClass} type="button" disabled={busy} onClick={() => void run(() =>
      accountMutation(endpoint, { status: offering.status === "published" ? "archived" : "published" }, "PATCH"), "Listing status updated.")}>
      {offering.status === "published" ? "Archive listing" : "Publish listing"}
    </button>
    {offering.kind === "product-selling" && <form onSubmit={(event) => submitForm(event, run, (fields) =>
      accountMutation(`${endpoint}/stock`, { capacity: Number(fields.get("capacity")) }, "PUT"), "Stock updated.")}>
      <TextField label="Total stock allocation" name="capacity">
        <input className={fieldClass} type="number" name="capacity" min={0} max={10000} defaultValue={offering.capacity} required />
      </TextField>
      <button className={linkClass} disabled={busy}>Save stock</button>
    </form>}
    {schedule && offering.status !== "archived" && <details>
      <summary className="cursor-pointer font-semibold">Schedule a session</summary>
      <form className="space-y-2" onSubmit={(event) => submitForm(event, run, (fields) => accountMutation(`${endpoint}/schedule`, {
        startsAt: localTime(inputText(fields, "time")), location: inputText(fields, "location"),
      }), "Session scheduled.", true)}>
        <TextField label="Session time (local time)" name="time" type="datetime-local" />
        <TextField label="Venue or online format" name="location" maxLength={180} />
        <button className={linkClass} disabled={busy}>Add session</button>
      </form>
    </details>}
  </article>;
}

function AttendanceForm({ offeringId, busy, run, endpoint }: { offeringId: string; busy: boolean; run: Run; endpoint: string }) {
  const [sessions, setSessions] = useState<ServiceSession[]>();
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    accountGet<ServiceSession[]>(`${api}/catalog/${offeringId}/schedule`).then((items) => { if (active) setSessions(items); })
      .catch((cause: unknown) => { if (active) setError(errorMessage(cause)); });
    return () => { active = false; };
  }, [offeringId]);
  return <form className="space-y-2" onSubmit={(event) => submitForm(event, run, (fields) =>
    accountMutation(endpoint, { action: "attendance", sessionId: fields.get("sessionId") }, "PATCH"), "Attendance recorded.")}>
    {error ? <Notice message={error} error /> : sessions?.length ? <>
      <TextField label="Session attended" name="sessionId"><select className={fieldClass} name="sessionId">
        {sessions.map((item) => <option key={item.id} value={item.id}>{serviceDate(item.startsAt)} IST · {item.location}</option>)}
      </select></TextField>
      <button className={linkClass} disabled={busy}>Record attendance</button>
    </> : <p className="text-sm">{sessions ? "No sessions have started." : "Loading sessions…"}</p>}
  </form>;
}

function AdminRequestCard({ item, busy, run }: { item: ServiceRequest; busy: boolean; run: Run }) {
  const endpoint = `${api}/requests/${item.id}`;
  const quote = serviceDefinition(item.kind).needsQuote && ["requested", "quoted"].includes(item.status);
  const active = item.status === "active";
  const attendance = ["yoga-and-meditation", "healing-and-mental-health"].includes(item.kind);
  const [benefit, setBenefit] = useState<number>();
  return <article className={`${dashboardPanel} space-y-3`}>
    <h3 className="text-base font-semibold">{item.title}</h3>
    <p className="break-words">{requestStatus(item.status)} · {item.customerEmail} · Quantity {item.quantity}</p>
    {item.details.startsOn && <p>{item.details.startsOn}{item.details.endsOn && ` to ${item.details.endsOn}`} · {item.details.guests} guests</p>}
    {item.details.from && <p>{item.details.from} to {item.details.destination}</p>}
    {item.details.shippingAddress && <p className="whitespace-pre-wrap">Ship to {item.details.shippingAddress}</p>}
    {item.tracking && <p>Shipping reference {item.tracking}</p>}
    {quote && <form className="space-y-2" onSubmit={(event) => submitForm(event, run, (fields) => accountMutation(`${endpoint}/quote`, {
      partnerPaise: paise(fields.get("partnerPaise")), feePaise: paise(fields.get("feePaise")), note: inputText(fields, "note"),
    }, "PUT"), "Quote sent to the customer.")}>
      <MoneyField label="Partner cost (₹)" name="partnerPaise" value={(item.quote?.partnerPaise ?? 0) / 100} />
      <MoneyField label="Service or platform fee (₹)" name="feePaise" value={(item.quote?.feePaise ?? 0) / 100} />
      <TextField label="Quote terms" name="note"><textarea className={fieldClass} name="note" rows={2} maxLength={500} defaultValue={item.quote?.note} required /></TextField>
      <button className={buttonClass} disabled={busy}>Send quote</button>
    </form>}
    {active && item.kind === "product-selling" && <form className="space-y-2" onSubmit={(event) => submitForm(event, run, (fields) =>
      accountMutation(endpoint, { action: "ship", tracking: inputText(fields, "tracking") }, "PATCH"), "Order marked shipped.")}>
      <TextField label="Shipping reference" name="tracking" maxLength={160} />
      <button className={buttonClass} disabled={busy}>Mark shipped</button>
    </form>}
    {attendance && (active || item.status === "completed") && <details>
      <summary className="cursor-pointer font-medium">Attendance</summary>
      <AttendanceForm offeringId={item.offeringId} busy={busy} run={run} endpoint={endpoint} />
    </details>}
    {active && item.kind === "hospitals" && <form className="space-y-2" onSubmit={(event) => submitForm(event, run, async (fields) => {
      const result = await accountMutation<{ discountPaise: number }>(endpoint, {
        action: "hospital-benefit", code: inputText(fields, "code"), reference: inputText(fields, "reference"),
        eligiblePaise: paise(fields.get("eligiblePaise")),
      }, "PATCH");
      setBenefit(result.discountPaise);
    }, "Treatment benefit recorded.", true)}>
      <TextField label="Membership code" name="code" maxLength={20} />
      <TextField label="Treatment invoice reference" name="reference" maxLength={150} />
      <MoneyField label="Eligible treatment amount (₹)" name="eligiblePaise" minimum={1} />
      <button className={buttonClass} disabled={busy}>Record 10% benefit</button>
      {benefit !== undefined && <p role="status">Recorded discount {serviceMoney(benefit)}</p>}
    </form>}
    {((active && !["events", "hospitals", "product-selling"].includes(item.kind)) || item.status === "shipped") &&
      <button className={linkClass} type="button" disabled={busy} onClick={() => void run(() =>
        accountMutation(endpoint, { action: "complete" }, "PATCH"), "Request completed.")}>Mark complete</button>}
    {item.status === "return_requested" && <button className={linkClass} type="button" disabled={busy} onClick={() => void run(() =>
      accountMutation(endpoint, { action: "cancel" }, "PATCH"), "Return approved. Finance can review the refund.")}>Approve return for refund review</button>}
  </article>;
}

function OffersAdmin({ offers, busy, run }: { offers: ServiceOffer[]; busy: boolean; run: Run }) {
  return <div className="grid items-start gap-4 lg:grid-cols-2">
    <form className={dashboardPanel} onSubmit={(event) => submitForm(event, run, (fields) => accountMutation(`${api}/promotions`, {
      kind: fields.get("kind"), title: inputText(fields, "title"), description: inputText(fields, "description"),
      code: inputText(fields, "code"), percent: Number(fields.get("percent")), maxUses: Number(fields.get("maxUses")),
      expiresAt: localTime(inputText(fields, "expiresAt")),
    }), "Offer draft created.", true)}>
      <h2 className="mb-3 text-lg font-semibold">New offer</h2>
      <fieldset className="space-y-3" disabled={busy}>
        <KindSelect />
        <TextField label="Offer title" name="title" maxLength={120} />
        <TextField label="Offer description" name="description" maxLength={500} />
        <TextField label="Offer code" name="code" maxLength={24} />
        <TextField label="Base price discount percentage" name="percent"><input className={fieldClass} type="number" name="percent" min={1} max={90} required /></TextField>
        <TextField label="Maximum redemptions" name="maxUses"><input className={fieldClass} type="number" name="maxUses" min={1} max={10000} required /></TextField>
        <TextField label="Offer expiry (local time)" name="expiresAt" type="datetime-local" />
        <button className={buttonClass}>Create offer draft</button>
      </fieldset>
    </form>
    <section className="space-y-3" aria-label="Managed offers">
      {offers.map((offer) => <article className={`${dashboardPanel} space-y-2`} key={offer.id}>
        <h3 className="font-semibold">{offer.title}</h3>
        <p>{offer.code} · {offer.percent}% · {offer.status}</p>
        <p>Ends {serviceDate(offer.expiresAt)} IST</p>
        <button className={linkClass} type="button" disabled={busy} onClick={() => void run(() => accountMutation(`${api}/promotions/${offer.id}`, {
          status: offer.status === "published" ? "archived" : "published",
        }, "PATCH"), "Offer status updated.")}>{offer.status === "published" ? "Archive offer" : "Publish offer"}</button>
      </article>)}
    </section>
  </div>;
}

export function ServiceManagement() {
  const router = useRouter();
  const [kind, setKind] = useState<ServiceKind>("events");
  const [tab, setTab] = useState<"listings" | "requests" | "offers">("listings");
  const [records, setRecords] = useState<{ kind: ServiceKind; listings: ServiceOffering[]; requests: ServiceRequest[]; offers: ServiceOffer[] }>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ message: string; error?: boolean }>();
  const [forbidden, setForbidden] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    Promise.all([
      accountGet<ServiceOffering[]>(`${api}/catalog/${kind}`),
      accountGet<ServiceRequest[]>(`${api}/requests`),
      accountGet<ServiceOffer[]>(`${api}/promotions`),
    ]).then(([listings, requests, offers]) => { if (active) setRecords({ kind, listings, requests, offers }); })
      .catch((cause: unknown) => {
        if (!active) return;
        if (cause instanceof ApiRequestError && cause.status === 401) router.replace("/login");
        else if (cause instanceof ApiRequestError && cause.status === 403) setForbidden(true);
        else setNotice({ message: errorMessage(cause), error: true });
      });
    return () => { active = false; };
  }, [kind, revision, router]);

  const run: Run = async (work, message) => {
    setBusy(true);
    setNotice(undefined);
    try {
      await work();
      setNotice({ message });
      setRevision((previous) => previous + 1);
      return true;
    } catch (cause) {
      if (cause instanceof ApiRequestError && cause.status === 401) router.replace("/login");
      else setNotice({ message: errorMessage(cause), error: true });
      return false;
    } finally { setBusy(false); }
  };

  const authorized = Boolean(records) && !forbidden;
  return <SuperAdminWorkspace title="Service management" authorized={authorized}
    fallbackNavigation={<Link className={linkClass} href="/dashboard">Member dashboard</Link>}>
    {notice && <Notice {...notice} />}
    {forbidden && <WorkspaceState title="Access denied" description="Sign in as a Super Admin to manage services." />}
    {!authorized && !forbidden && !notice && <p role="status">Loading services…</p>}
    {authorized && records && <>
      <div className="flex flex-wrap gap-3" aria-label="Management views">
        {(["listings", "requests", "offers"] as const).map((view) => <button className={tab === view ? buttonClass : linkClass}
          aria-pressed={view === tab} type="button" key={view} onClick={() => setTab(view)}>{view === "listings" ? "Listings" : view === "requests" ? "Requests" : "Offers"}</button>)}
      </div>
      {tab === "listings" && <>
        <KindSelect value={kind} onChange={setKind} />
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <NewListing kind={kind} key={kind} busy={busy} run={run} />
          <section className="space-y-3" aria-label="Managed listings">
            {records.kind !== kind ? <p role="status">Loading listings…</p> : records.listings.length
              ? records.listings.map((offering) => <ListingCard key={offering.id} offering={offering} busy={busy} run={run} />)
              : <p>No listings for this service.</p>}
          </section>
        </div>
      </>}
      {tab === "requests" && <>
        <form className={`${dashboardPanel} max-w-md space-y-2`} onSubmit={(event) => submitForm(event, run, (fields) =>
          accountMutation(`${api}/check-in`, { code: inputText(fields, "code") }), "Event ticket checked in.", true)}>
          <h2 className="text-lg font-semibold">Event check-in</h2>
          <TextField label="Ticket code" name="code" maxLength={20} />
          <button className={buttonClass} disabled={busy}>Check in ticket</button>
        </form>
        {records.requests.length === 0 && <p>No service requests yet.</p>}
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {records.requests.map((item) => <AdminRequestCard key={item.id} item={item} busy={busy} run={run} />)}
        </div>
      </>}
      {tab === "offers" && <OffersAdmin offers={records.offers} busy={busy} run={run} />}
    </>}
  </SuperAdminWorkspace>;
}
