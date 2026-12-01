import { counsellingOptions, type BookingStatus, type CounsellingBooking, type CounsellingOption, type PaymentMode, type StaffCounsellingBooking } from "@tig/contracts";
import type { TransactionSql } from "postgres";
import { db, newId } from "../../db/database.js";
import { HttpError } from "../../http-error.js";

const missing = () => new HttpError(404, "BOOKING_NOT_FOUND", "Booking not found.");

type BookingRow = Omit<CounsellingBooking, "appointmentDetails"> & { appointmentDetails: string | null };

async function readBookings(userId: string | null, bookingId?: string, offeringId?: string, mode?: PaymentMode) {
  const rows = await db()<BookingRow[]>`
    SELECT b._id AS id, p._id AS order_id, o.title, c.name AS counsellor_name, s.starts_at, s.ends_at, b.expires_at,
      CASE WHEN b.status = 'held' AND b.expires_at <= clock_timestamp() THEN 'expired' ELSE b.status END AS status,
      b.status IN ('held', 'confirmed') AND s.starts_at > clock_timestamp()
        AND (b.status = 'confirmed' OR b.expires_at > clock_timestamp()) AS can_cancel,
      CASE WHEN b.status IN ('confirmed', 'completed') AND (${userId}::text IS NULL OR p.mode = ${mode ?? null})
        THEN s.appointment_details END AS appointment_details
    FROM bookings b JOIN orders p ON p.booking_id = b._id JOIN counselling_slots s ON s._id = b.slot_id
      JOIN counselling_offerings o ON o._id = s.offering_id JOIN counsellors c ON c._id = o.counsellor_id
    WHERE (${userId}::text IS NULL OR b.user_id = ${userId}) AND (${bookingId ?? null}::text IS NULL OR b._id = ${bookingId ?? null})
      AND (${offeringId ?? null}::text IS NULL OR o._id = ${offeringId ?? null})
    ORDER BY b.created_at DESC, b._id DESC LIMIT 100`;
  return rows.map(({ appointmentDetails, ...row }) => ({ ...row, appointmentDetails: appointmentDetails ?? undefined }));
}

export const myBookings = (userId: string, mode: PaymentMode) => readBookings(userId, undefined, undefined, mode);
export async function offeringBookings(offeringId: string): Promise<StaffCounsellingBooking[]> {
  const bookings = await readBookings(null, undefined, offeringId);
  if (!bookings.length) return [];
  const sql = db();
  const contacts = await sql<{ id: string; customerName: string; customerEmail: string; canComplete: boolean }[]>`
    SELECT b._id AS id, u.name AS customer_name, u.email AS customer_email,
      b.status = 'confirmed' AND s.ends_at <= clock_timestamp() AS can_complete
    FROM bookings b JOIN users u ON u._id = b.user_id JOIN counselling_slots s ON s._id = b.slot_id
    WHERE b._id IN ${sql(bookings.map(({ id }) => id))}`;
  const byId = new Map(contacts.map((contact) => [contact.id, contact]));
  return bookings.flatMap((booking) => {
    const contact = byId.get(booking.id);
    return contact ? [{ ...booking, ...contact }] : [];
  });
}

export async function readBooking(userId: string, id: string, mode?: PaymentMode) {
  const [booking] = await readBookings(userId, id, undefined, mode);
  if (!booking) throw missing();
  return booking;
}

export async function holdBooking(userId: string, offeringId: string, slotId: string, mode: PaymentMode) {
  const id = await db().begin(async (sql) => {
    const [slot] = await sql<{ capacity: number; title: string; option: CounsellingOption }[]>`
      SELECT s.capacity, o.title, o.option FROM counselling_slots s JOIN counselling_offerings o ON o._id = s.offering_id
      JOIN counsellors c ON c._id = o.counsellor_id WHERE s._id = ${slotId} AND o._id = ${offeringId}
        AND o.status = 'published' AND c.verified_at IS NOT NULL AND s.starts_at > clock_timestamp()
      FOR UPDATE OF s FOR SHARE OF o`;
    if (!slot) throw new HttpError(409, "SLOT_UNAVAILABLE", "This appointment time is unavailable.");
    await sql`UPDATE bookings SET status = 'expired' WHERE slot_id = ${slotId} AND status = 'held' AND expires_at <= clock_timestamp()`;
    const [existing] = await sql<{ _id: string; mode: PaymentMode }[]>`
      SELECT b._id, p.mode FROM bookings b JOIN orders p ON p.booking_id = b._id
      WHERE b.slot_id = ${slotId} AND b.user_id = ${userId} AND b.status IN ('held', 'confirmed')`;
    if (existing) {
      if (existing.mode !== mode) throw new HttpError(409, "ORDER_MODE_CHANGED", "This appointment belongs to another payment environment.");
      return existing._id;
    }
    const [count] = await sql<{ reserved: number }[]>`
      SELECT count(*)::int AS reserved FROM bookings WHERE slot_id = ${slotId} AND status IN ('held', 'confirmed')`;
    if (count.reserved >= slot.capacity) throw new HttpError(409, "SLOT_FULL", "This appointment is full. Choose another time.");
    const bookingId = newId();
    const [held] = await sql`
      INSERT INTO bookings (_id, user_id, slot_id, expires_at)
      SELECT ${bookingId}, ${userId}, _id, LEAST(starts_at, clock_timestamp() + interval '15 minutes')
      FROM counselling_slots WHERE _id = ${slotId} AND starts_at > clock_timestamp() RETURNING _id`;
    if (!held) throw new HttpError(409, "SLOT_UNAVAILABLE", "This appointment time is unavailable.");
    const pricing = { title: slot.title, currency: "INR", totalPaise: counsellingOptions[slot.option].pricePaise };
    await sql`INSERT INTO orders (_id, user_id, kind, booking_id, mode, pricing, status, payment_status, open)
      VALUES (${newId()}, ${userId}, 'booking', ${bookingId}, ${mode}, ${sql.json(pricing)}, 'pending', 'awaiting', false)`;
    return bookingId;
  });
  return readBooking(userId, id, mode);
}

export async function requireBookingHold(bookingId: string) {
  const [held] = await db()`SELECT b._id FROM bookings b JOIN counselling_slots s ON s._id = b.slot_id
    JOIN counselling_offerings o ON o._id = s.offering_id WHERE b._id = ${bookingId}
    AND b.status = 'held' AND b.expires_at > clock_timestamp() AND o.status = 'published'`;
  if (!held) throw new HttpError(409, "BOOKING_UNAVAILABLE", "This reservation is no longer accepting payments.");
}

async function lockSlot(sql: TransactionSql, id: string) {
  await sql`SELECT s._id FROM counselling_slots s JOIN bookings b ON b.slot_id = s._id WHERE b._id = ${id} FOR UPDATE OF s`;
}

export async function settleBooking(sql: TransactionSql, id: string, refunded: boolean): Promise<"fulfilled" | "refund_pending"> {
  await lockSlot(sql, id);
  if (refunded) {
    await sql`UPDATE bookings SET status = 'cancelled' WHERE _id = ${id} AND status IN ('held', 'confirmed')`;
    return "fulfilled";
  }
  const [booking] = await sql<{ status: BookingStatus }[]>`UPDATE bookings SET status = CASE
      WHEN status = 'held' AND expires_at > clock_timestamp() THEN 'confirmed'
      WHEN status = 'held' THEN 'expired' ELSE status END
    WHERE _id = ${id} RETURNING status`;
  return booking.status === "confirmed" || booking.status === "completed" ? "fulfilled" : "refund_pending";
}

export async function cancelBooking(userId: string, id: string) {
  await db().begin(async (sql) => {
    const [order] = await sql<{ _id: string }[]>`SELECT _id FROM orders WHERE booking_id = ${id} AND user_id = ${userId} FOR UPDATE`;
    if (!order) throw missing();
    await lockSlot(sql, id);
    const [cancelled] = await sql`UPDATE bookings b SET status = 'cancelled' FROM counselling_slots s
      WHERE b._id = ${id} AND s._id = b.slot_id AND s.starts_at > clock_timestamp()
        AND (b.status IN ('confirmed', 'cancelled') OR (b.status = 'held' AND b.expires_at > clock_timestamp())) RETURNING b._id`;
    if (!cancelled) throw new HttpError(409, "BOOKING_CANCELLATION_UNAVAILABLE", "This appointment can no longer be cancelled.");
    await sql`UPDATE orders SET status = 'refund_pending', updated_at = now(),
      refund_request = COALESCE(refund_request, ${sql.json({ reason: "Appointment cancelled by customer.", requestedAt: new Date().toISOString() })})
      WHERE _id = ${order._id} AND status IN ('fulfilled', 'partially_refunded')`;
  });
  return readBooking(userId, id);
}

export async function completeBooking(offeringId: string, id: string) {
  const [saved] = await db()`UPDATE bookings b SET status = 'completed' FROM counselling_slots s
    WHERE b._id = ${id} AND b.slot_id = s._id AND s.offering_id = ${offeringId}
      AND b.status IN ('confirmed', 'completed') AND s.ends_at <= clock_timestamp() RETURNING b._id`;
  if (!saved) throw new HttpError(409, "BOOKING_COMPLETION_UNAVAILABLE", "Only a confirmed appointment that has ended can be completed.");
  return (await readBookings(null, id, offeringId))[0];
}
