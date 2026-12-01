"use client";

import { counsellingOptions, type CounsellingBooking, type CounsellingDetail, type CounsellingOffering, type CounsellingOrder } from "@tig/contracts";
import Link from "@/components/site-link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AccountShell, buttonClass, linkClass, Notice, servicePanelClass } from "@/components/account-ui";
import { rupees } from "@/features/membership/labels";
import { orderStatus } from "@/features/membership/payment-ui";
import { useRazorpayOrder } from "@/features/payments/use-razorpay-order";
import { accountGet, accountMutation, ApiRequestError, errorMessage, publicGet } from "@/lib/auth-api";

const path = "/career-counselling";
const panel = servicePanelClass;
const time = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
export const appointmentTime = (value: string) => `${time.format(new Date(value))} IST`;

const bookingLabels = {
  held: "Awaiting payment", confirmed: "Confirmed", cancelled: "Cancelled", expired: "Reservation expired", completed: "Completed",
};

function Navigation() {
  return <nav aria-label="Counselling" className="flex flex-wrap gap-4">
    <Link className={linkClass} href={path}>Career Counselling</Link>
    <Link className={linkClass} href={`${path}/my`}>My appointments</Link>
  </nav>;
}

function useCounsellingData<T>(url: string, requiresAccount = false) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState("");
  const router = useRouter();
  useEffect(() => {
    let mounted = true;
    const load = requiresAccount ? accountGet<T> : publicGet<T>;
    load(url).then((result) => { if (mounted) setData(result); }).catch((cause: unknown) => {
      if (!mounted) return;
      if (requiresAccount && cause instanceof ApiRequestError && cause.status === 401) router.replace("/login");
      else setError(errorMessage(cause));
    });
    return () => { mounted = false; };
  }, [url, requiresAccount, router]);
  return { data, setData, error, setError };
}

export function CounsellingCatalog() {
  const { data, error } = useCounsellingData<CounsellingOffering[]>(path);
  return <AccountShell title="Career Counselling" wide intro={{ description: "Explore counselling options and book a session with a verified counsellor.", photo: "workspace" }}>
    <Navigation />
    {error && <Notice message={error} error />}
    {!data && !error && <p role="status">Loading counselling offerings…</p>}
    {data?.length === 0 && <p>No counselling offerings are currently published.</p>}
    <ul className="grid gap-4 sm:grid-cols-2">
      {data?.map((item) => <li key={item.id} className={panel}>
        <h2 className="text-lg font-semibold"><Link className={linkClass} href={`${path}/${item.id}`}>{item.title}</Link></h2>
        <p>{item.counsellor.name} · Verified counsellor</p>
        <p>{counsellingOptions[item.option].label} · {rupees(counsellingOptions[item.option].pricePaise)}</p>
      </li>)}
    </ul>
  </AccountShell>;
}

export function CounsellingOfferingPage({ id }: { id: string }) {
  const { data, error } = useCounsellingData<CounsellingDetail>(`${path}/${id}`);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [signInRequired, setSignInRequired] = useState(false);
  const router = useRouter();

  async function reserve(slotId: string) {
    setBusy(true);
    setNotice("");
    setSignInRequired(false);
    try {
      const booking = await accountMutation<CounsellingBooking>(`${path}/requests`, { offeringId: id, slotId });
      router.push(`${path}/orders/${booking.orderId}`);
    } catch (cause) {
      setNotice(errorMessage(cause));
      setSignInRequired(cause instanceof ApiRequestError && cause.status === 401);
      setBusy(false);
    }
  }

  return <AccountShell title={data?.title ?? "Counselling offering"}>
    <Navigation />
    {error && <Notice message={error} error />}
    {!data && !error && <p role="status">Loading appointment times…</p>}
    {data && <>
      <p className="break-words whitespace-pre-wrap">{data.description}</p>
      <p className="font-semibold">{counsellingOptions[data.option].label} · {rupees(counsellingOptions[data.option].pricePaise)}</p>
      <section className={panel}>
        <h2 className="font-semibold">{data.counsellor.name} · Verified counsellor</h2>
        <p className="break-words">{data.counsellor.credentials}</p>
      </section>
      <h2 className="text-lg font-semibold">Appointment times</h2>
      <p>A seat is held for up to 15 minutes while you pay.</p>
      {notice && <Notice message={notice} error />}
      {signInRequired && <Link className={linkClass} href="/login">Sign in to make an appointment</Link>}
      {data.slots.length === 0 && <p>No upcoming appointments.</p>}
      <ul className="space-y-3">
        {data.slots.map((slot) => <li key={slot.id} className={panel}>
          <p>{appointmentTime(slot.startsAt)} to {appointmentTime(slot.endsAt)}</p>
          <p>{slot.available} of {slot.capacity} seats available</p>
          <button className={buttonClass} type="button" disabled={busy || slot.available < 1}
            aria-label={`Reserve appointment for ${appointmentTime(slot.startsAt)}`} onClick={() => void reserve(slot.id)}>Reserve appointment</button>
        </li>)}
      </ul>
    </>}
  </AccountShell>;
}

function Appointment({ booking }: { booking: CounsellingBooking }) {
  return <div className="space-y-2">
    <h2 className="break-words text-lg font-semibold">{booking.title}</h2>
    <p>{booking.counsellorName} · {bookingLabels[booking.status]}</p>
    <p>{appointmentTime(booking.startsAt)} to {appointmentTime(booking.endsAt)}</p>
    {booking.status === "held" && <p>Payment due by {appointmentTime(booking.expiresAt)}</p>}
    {booking.appointmentDetails && <p className="break-words whitespace-pre-wrap">{booking.appointmentDetails}</p>}
  </div>;
}

export function MyAppointments() {
  const { data, error } = useCounsellingData<CounsellingBooking[]>(`/me${path}`, true);
  return <AccountShell title="My counselling appointments">
    <Navigation />
    {error && <Notice message={error} error />}
    {!data && !error && <p role="status">Loading your appointments…</p>}
    {data?.length === 0 && <p>You have no counselling appointments.</p>}
    <ul className="space-y-3">
      {data?.map((booking) => <li className={panel} key={booking.id}>
        <Appointment booking={booking} />
        <Link className={linkClass} href={`${path}/orders/${booking.orderId}`}>View appointment and payment</Link>
      </li>)}
    </ul>
  </AccountShell>;
}

export function BookingPayment({ id }: { id: string }) {
  const { order, setOrder, busy, setBusy, notice, setNotice, watchPayment, pay, reconcile } =
    useRazorpayOrder<CounsellingOrder>(`/booking-orders/${id}`, (order) => order.pricing.title);
  const [confirmCancel, setConfirmCancel] = useState(false);

  async function cancel(bookingId: string) {
    setBusy(true);
    setNotice(undefined);
    try {
      const booking = await accountMutation<CounsellingBooking>(`/bookings/${bookingId}/cancel`, {});
      setOrder((prior) => prior && { ...prior, booking });
      setOrder(await accountGet<CounsellingOrder>(`/booking-orders/${id}`));
      setConfirmCancel(false);
      setNotice({ message: "Appointment cancelled." });
    } catch (cause) {
      setNotice({ message: errorMessage(cause), error: true });
    } finally {
      setBusy(false);
    }
  }

  return <AccountShell title="Counselling appointment">
    <Navigation />
    {notice && <Notice {...notice} />}
    {!order && !notice && <p role="status">Loading your appointment…</p>}
    {order && <>
      <div className={panel}>
        <Appointment booking={order.booking} />
        <p>{rupees(order.pricing.totalPaise)} · {orderStatus(order)}{order.mode === "test" && " · Test mode"}</p>
        {order.receipt && <p className="break-words">Payment reference {order.receipt.paymentId}</p>}
        {order.refundedPaise > 0 && <p>Refunded {rupees(order.refundedPaise)}</p>}
      </div>
      {watchPayment && <p role="status">Waiting for Razorpay to confirm payment.</p>}
      <div className="flex flex-wrap gap-4">
        {order.status === "pending" && order.booking.status === "held" && !watchPayment &&
          <button className={buttonClass} type="button" disabled={busy} onClick={() => void pay()}>Pay with Razorpay</button>}
        <button className={linkClass} type="button" disabled={busy} onClick={() => void reconcile()}>Check payment status</button>
        {order.booking.canCancel && !confirmCancel &&
          <button className={linkClass} type="button" disabled={busy} onClick={() => setConfirmCancel(true)}>Cancel appointment</button>}
      </div>
      {order.booking.canCancel && confirmCancel && <div className={panel}>
        <p>Release your seat? If payment was captured, cancellation sends it to the refund review queue.</p>
        <div className="flex flex-wrap gap-4">
          <button className={buttonClass} type="button" disabled={busy} onClick={() => void cancel(order.booking.id)}>Confirm cancellation</button>
          <button className={linkClass} type="button" disabled={busy} onClick={() => setConfirmCancel(false)}>Keep appointment</button>
        </div>
      </div>}
    </>}
  </AccountShell>;
}
