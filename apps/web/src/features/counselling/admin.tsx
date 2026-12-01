"use client";

import { counsellingOptions, type CounsellingDetail, type CounsellingOffering, type Counsellor, type StaffCounsellingBooking } from "@tig/contracts";
import Link from "@/components/site-link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AccountShell, buttonClass, fieldClass, linkClass, Notice, servicePanelClass } from "@/components/account-ui";
import { accountGet, accountMutation, errorMessage } from "@/lib/auth-api";
import { appointmentTime } from "./customer";

const root = "/admin/career-counselling";
const panel = servicePanelClass;

function formData(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  return new FormData(event.currentTarget);
}

function useAdminAction(refresh: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ message: string; error?: boolean }>();
  useEffect(() => {
    let mounted = true;
    refresh().catch((cause: unknown) => { if (mounted) setNotice({ message: errorMessage(cause), error: true }); });
    return () => { mounted = false; };
  }, [refresh]);
  async function save(path: string, input: object, message: string, method?: "PATCH", form?: HTMLFormElement) {
    setBusy(true);
    setNotice(undefined);
    try {
      await accountMutation(path, input, method);
      form?.reset();
      await refresh();
      setNotice({ message });
    } catch (cause) {
      setNotice({ message: errorMessage(cause), error: true });
    } finally {
      setBusy(false);
    }
  }
  return { busy, notice, save };
}

export function AdminCounselling() {
  const [counsellors, setCounsellors] = useState<Counsellor[]>();
  const [offerings, setOfferings] = useState<CounsellingOffering[]>();
  const refresh = useCallback(async () => {
    const [staff, catalog] = await Promise.all([
      accountGet<Counsellor[]>(`${root}/counsellors`), accountGet<CounsellingOffering[]>(`${root}/offerings`),
    ]);
    setCounsellors(staff);
    setOfferings(catalog);
  }, []);
  const { busy, notice, save } = useAdminAction(refresh);

  return <AccountShell title="Manage Career Counselling" wide>
    <Link className={linkClass} href="/admin">Admin dashboard</Link>
    {notice && <Notice {...notice} />}
    {!counsellors && !notice && <p role="status">Loading counselling management…</p>}
    {counsellors && <div className="grid items-start gap-5 lg:grid-cols-2">
      <section className={panel}>
        <h2 className="text-lg font-semibold">Counsellors</h2>
        <form className="space-y-3" onSubmit={(event) => {
          const data = formData(event);
          void save(`${root}/counsellors`, { name: data.get("name"), credentials: data.get("credentials") },
            "Counsellor added.", undefined, event.currentTarget);
        }}>
          <label className="block">Counsellor name<input name="name" className={fieldClass} required maxLength={120} /></label>
          <label className="block">Public credentials summary<textarea name="credentials" className={fieldClass} required maxLength={500} /></label>
          <button className={buttonClass} type="submit" disabled={busy}>Add counsellor</button>
        </form>
        <ul className="space-y-3">
          {counsellors.map((person) => <li className="space-y-2 border-t border-slate-200 pt-3" key={person.id}>
            <p>{person.name} · {person.verified ? "Verified" : "Awaiting verification"}</p>
            <p className="break-words">{person.credentials}</p>
            {!person.verified && <button className={linkClass} type="button" disabled={busy}
              onClick={() => void save(`${root}/counsellors/${person.id}/verify`, {}, "Counsellor verified.")}>Mark credentials verified</button>}
          </li>)}
        </ul>
      </section>
      <section className={panel}>
        <h2 className="text-lg font-semibold">Offerings</h2>
        <form className="space-y-3" onSubmit={(event) => {
          const data = formData(event);
          void save(`${root}/offerings`, {
            counsellorId: data.get("counsellor"), option: data.get("option"), title: data.get("title"), description: data.get("description"),
          }, "Draft offering created.", undefined, event.currentTarget);
        }}>
          <label className="block">Counsellor<select name="counsellor" className={fieldClass} defaultValue="" required>
            <option value="">Choose a counsellor</option>
            {counsellors.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
          </select></label>
          <label className="block">Counselling option<select name="option" className={fieldClass} defaultValue="" required>
            <option value="">Choose an option</option>
            {Object.entries(counsellingOptions).map(([value, option]) => <option key={value} value={value}>{option.label}</option>)}
          </select></label>
          <label className="block">Offering title<input name="title" className={fieldClass} required maxLength={160} /></label>
          <label className="block">Description<textarea name="description" className={fieldClass} required maxLength={2500} /></label>
          <button className={buttonClass} type="submit" disabled={busy}>Create draft offering</button>
        </form>
        <ul className="space-y-3">
          {offerings?.map((offering) => <li className="border-t border-slate-200 pt-3" key={offering.id}>
            <Link className={linkClass} href={`${root}/${offering.id}`}>{offering.title}</Link> · {offering.status}
          </li>)}
        </ul>
      </section>
    </div>}
  </AccountShell>;
}

export function AdminOffering({ id }: { id: string }) {
  const path = `${root}/offerings/${id}`;
  const [offering, setOffering] = useState<CounsellingDetail>();
  const [bookings, setBookings] = useState<StaffCounsellingBooking[]>();
  const refresh = useCallback(async () => {
    const [detail, appointments] = await Promise.all([
      accountGet<CounsellingDetail>(path), accountGet<StaffCounsellingBooking[]>(`${path}/bookings`),
    ]);
    setOffering(detail);
    setBookings(appointments);
  }, [path]);
  const { busy, notice, save } = useAdminAction(refresh);

  return <AccountShell title={offering?.title ?? "Manage counselling offering"} wide>
    <Link className={linkClass} href={root}>Manage Career Counselling</Link>
    {notice && <Notice {...notice} />}
    {!offering && !notice && <p role="status">Loading offering…</p>}
    {offering && <>
      <p>{offering.counsellor.name} · {offering.status}</p>
      <div>
        {offering.status === "published"
          ? <button className={linkClass} type="button" disabled={busy}
              onClick={() => void save(path, { status: "archived" }, "Offering archived.", "PATCH")}>Archive offering</button>
          : <button className={buttonClass} type="button" disabled={busy || !offering.counsellor.verified}
              onClick={() => void save(path, { status: "published" }, "Offering published.", "PATCH")}>Publish offering</button>}
        {!offering.counsellor.verified && <p>Verify the counsellor before publishing.</p>}
      </div>
      <section className={panel}>
        <h2 className="text-lg font-semibold">Appointment slots</h2>
        {offering.status !== "archived" && <form className="space-y-3" onSubmit={(event) => {
          const data = formData(event);
          void save(`${path}/slots`, {
            startsAt: new Date(String(data.get("start"))).toISOString(),
            endsAt: new Date(String(data.get("end"))).toISOString(),
            capacity: Number(data.get("capacity")), appointmentDetails: data.get("details"),
          }, "Appointment slot added.", undefined, event.currentTarget);
        }}>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">Start time (your local time)<input type="datetime-local" name="start" className={fieldClass} required /></label>
            <label className="block">End time (your local time)<input type="datetime-local" name="end" className={fieldClass} required /></label>
          </div>
          {counsellingOptions[offering.option].group
            ? <label className="block">Group capacity<input type="number" name="capacity" className={fieldClass} required min={1} max={100} defaultValue={2} /></label>
            : <input type="hidden" name="capacity" value="1" />}
          <label className="block">Private appointment instructions<textarea name="details" className={fieldClass} required maxLength={1000} /></label>
          <button className={buttonClass} type="submit" disabled={busy}>Add appointment slot</button>
        </form>}
        <ul className="space-y-2">
          {offering.slots.map((slot) => <li key={slot.id}>{appointmentTime(slot.startsAt)} to {appointmentTime(slot.endsAt)} · {slot.available} of {slot.capacity} seats available</li>)}
        </ul>
      </section>
      <section className={panel}>
        <h2 className="text-lg font-semibold">Bookings</h2>
        {bookings?.length === 0 && <p>No appointments have been booked.</p>}
        <ul className="space-y-3">
          {bookings?.map((booking) => <li key={booking.id} className="space-y-2 border-t border-slate-200 pt-3">
            <p className="break-words">{booking.customerName} · {booking.customerEmail}</p>
            <p>{appointmentTime(booking.startsAt)} · {booking.status}</p>
            {booking.canComplete &&
              <button className={linkClass} type="button" disabled={busy}
                onClick={() => void save(`${path}/bookings/${booking.id}/complete`, {}, "Appointment completed.")}>Mark appointment complete</button>}
          </li>)}
        </ul>
      </section>
    </>}
  </AccountShell>;
}
