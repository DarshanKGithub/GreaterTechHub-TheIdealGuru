import { counsellingOptions, type CounsellingDetail, type CounsellingOffering, type CounsellingOption, type CounsellingSlot, type Counsellor } from "@tig/contracts";
import { db, newId } from "../../db/database.js";
import { HttpError } from "../../http-error.js";

const unavailable = () => new HttpError(404, "OFFERING_NOT_FOUND", "Counselling offering not found.");

export async function listOfferings(admin: boolean, id?: string) {
  const sql = db();
  return sql<CounsellingOffering[]>`
    SELECT o._id AS id, o.title, o.description, o.option, o.status,
      jsonb_build_object('id', c._id, 'name', c.name, 'credentials', c.credentials, 'verified', c.verified_at IS NOT NULL) AS counsellor
    FROM counselling_offerings o JOIN counsellors c ON c._id = o.counsellor_id
    WHERE (${admin} OR (o.status = 'published' AND c.verified_at IS NOT NULL))
      AND (${id ?? null}::text IS NULL OR o._id = ${id ?? null})
    ORDER BY o.title, o._id LIMIT 100
  `;
}

export async function offeringDetail(id: string, admin = false): Promise<CounsellingDetail> {
  const [offering] = await listOfferings(admin, id);
  if (!offering) throw unavailable();
  const slots = await listSlots({ offeringId: id, admin });
  return { ...offering, slots };
}

export async function listSlots({ offeringId, counsellorId, admin = false }: {
  offeringId?: string; counsellorId?: string; admin?: boolean;
}) {
  return db()<CounsellingSlot[]>`
    SELECT s._id AS id, o._id AS offering_id, s.starts_at, s.ends_at, s.capacity, s.capacity -
      (SELECT count(*)::int FROM bookings b WHERE b.slot_id = s._id AND
        (b.status = 'confirmed' OR (b.status = 'held' AND b.expires_at > clock_timestamp()))) AS available
    FROM counselling_slots s JOIN counselling_offerings o ON o._id = s.offering_id
      JOIN counsellors c ON c._id = o.counsellor_id
    WHERE (${offeringId ?? null}::text IS NULL OR o._id = ${offeringId ?? null})
      AND (${counsellorId ?? null}::text IS NULL OR c._id = ${counsellorId ?? null})
      AND (${admin} OR (s.starts_at > clock_timestamp() AND o.status = 'published' AND c.verified_at IS NOT NULL))
    ORDER BY s.starts_at LIMIT 100
  `;
}

export async function listCounsellors() {
  return db()<Counsellor[]>`SELECT _id AS id, name, credentials, verified_at IS NOT NULL AS verified
    FROM counsellors ORDER BY name LIMIT 100`;
}

export async function createCounsellor(name: string, credentials: string) {
  const [row] = await db()<Counsellor[]>`INSERT INTO counsellors (_id, name, credentials) VALUES (${newId()}, ${name}, ${credentials})
    RETURNING _id AS id, name, credentials, false AS verified`;
  return row;
}

export async function verifyCounsellor(id: string, actor: string) {
  const [row] = await db()<Counsellor[]>`UPDATE counsellors SET verified_at = COALESCE(verified_at, now()),
    verified_by = COALESCE(verified_by, ${actor}) WHERE _id = ${id} RETURNING _id AS id, name, credentials, true AS verified`;
  if (!row) throw new HttpError(404, "COUNSELLOR_NOT_FOUND", "Counsellor not found.");
  return row;
}

export async function createOffering(input: { counsellorId: string; title: string; description: string; option: CounsellingOption }) {
  const id = newId();
  const [saved] = await db()`INSERT INTO counselling_offerings (_id, counsellor_id, title, description, option)
    SELECT ${id}, _id, ${input.title}, ${input.description}, ${input.option} FROM counsellors WHERE _id = ${input.counsellorId}
    RETURNING _id`;
  if (!saved) throw new HttpError(404, "COUNSELLOR_NOT_FOUND", "Counsellor not found.");
  return (await listOfferings(true, id))[0];
}

export async function changePublication(id: string, status: "published" | "archived") {
  const [saved] = await db()`UPDATE counselling_offerings o SET status = ${status} FROM counsellors c
    WHERE o._id = ${id} AND c._id = o.counsellor_id AND (${status} = 'archived' OR c.verified_at IS NOT NULL)
    RETURNING o._id`;
  if (!saved) {
    if (!(await listOfferings(true, id))[0]) throw unavailable();
    throw new HttpError(409, "COUNSELLOR_UNVERIFIED", "Verify the counsellor before publishing the offering.");
  }
  return (await listOfferings(true, id))[0];
}

export async function createSlot(id: string, input: { startsAt: string; endsAt: string; capacity: number; appointmentDetails: string }) {
  return db().begin(async (sql) => {
    const [offering] = await sql<{ counsellorId: string; option: CounsellingOption }[]>`
      SELECT o.counsellor_id, o.option FROM counselling_offerings o JOIN counsellors c ON c._id = o.counsellor_id
      WHERE o._id = ${id} AND o.status <> 'archived' FOR UPDATE OF c`;
    if (!offering) throw unavailable();
    if (!counsellingOptions[offering.option].group && input.capacity !== 1) {
      throw new HttpError(400, "INVALID_CAPACITY", "Personal and face-to-face appointments have one seat.");
    }
    const [slot] = await sql<CounsellingSlot[]>`
      INSERT INTO counselling_slots (_id, offering_id, starts_at, ends_at, capacity, appointment_details)
      SELECT ${newId()}, ${id}, ${input.startsAt}, ${input.endsAt}, ${input.capacity}, ${input.appointmentDetails}
      WHERE ${input.startsAt}::timestamptz > clock_timestamp() AND ${input.endsAt}::timestamptz > ${input.startsAt}::timestamptz
        AND NOT EXISTS (
          SELECT 1 FROM counselling_slots s JOIN counselling_offerings o ON o._id = s.offering_id
          WHERE o.counsellor_id = ${offering.counsellorId}
            AND s.starts_at < ${input.endsAt}::timestamptz AND s.ends_at > ${input.startsAt}::timestamptz
        )
      RETURNING _id AS id, offering_id, starts_at, ends_at, capacity, capacity AS available`;
    if (!slot) throw new HttpError(409, "SLOT_UNAVAILABLE", "Choose a future time that does not overlap another appointment for this counsellor.");
    return slot;
  });
}
