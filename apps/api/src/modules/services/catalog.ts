import {
  serviceDefinition, type ServiceKind, type ServiceOffer, type ServiceOffering, type ServiceOfferingDraft, type ServiceSession,
} from "@tig/contracts";
import { db, newId } from "../../db/database.js";
import { HttpError } from "../../http-error.js";

export type OfferingRow = Omit<ServiceOffering, "id" | "startsAt"> & { _id: string; startsAt: Date | null };
type OfferRow = Omit<ServiceOffer, "id" | "expiresAt"> & { _id: string; expiresAt: Date };

function offeringView(row: OfferingRow, staff = false): ServiceOffering {
  const { _id, startsAt, partnerUrl, partnerVerified, ...offering } = row;
  return { ...offering, id: _id, startsAt: startsAt?.toISOString(), ...(staff && { partnerUrl, partnerVerified }) };
}

export async function listOfferings(kind: ServiceKind, staff = false) {
  const sql = db();
  const rows = await sql<OfferingRow[]>`SELECT * FROM service_offerings WHERE kind = ${kind}
    ${staff ? sql`` : sql`AND status = 'published' AND (starts_at IS NULL OR starts_at > now())`}
    ORDER BY starts_at NULLS LAST, title, _id LIMIT 100`;
  return rows.map((row) => offeringView(row, staff));
}

export async function readOffering(kind: ServiceKind, id: string) {
  const [row] = await db()<OfferingRow[]>`SELECT * FROM service_offerings WHERE _id = ${id} AND kind = ${kind}
    AND status = 'published' AND (starts_at IS NULL OR starts_at > now())`;
  if (!row) throw new HttpError(404, "SERVICE_NOT_FOUND", "This listing is unavailable.");
  return offeringView(row);
}

export async function createOffering(input: ServiceOfferingDraft) {
  const {
    kind, option, title, description, location, partner, partnerVerified, partnerUrl, startsAt, capacity, sku, durationDays,
  } = input;
  const definition = serviceDefinition(kind);
  if (!Object.hasOwn(definition.options, option)) throw new HttpError(400, "INVALID_SERVICE_OPTION", "Select an option for this service.");
  const basePaise = definition.options[option].pricePaise ?? input.basePaise;
  if (!basePaise) throw new HttpError(400, "PRICE_REQUIRED", "Enter the price for this listing.");
  if ((kind === "events" || kind === "medical-counselling") && (!startsAt || !capacity || !location)) {
    throw new HttpError(400, "SCHEDULE_REQUIRED", "Enter the schedule, location and capacity.");
  }
  if (kind === "medical-counselling" && option === "personal" && capacity !== 1) {
    throw new HttpError(400, "INVALID_CAPACITY", "A personal appointment has one place.");
  }
  if (kind === "hotels" && !location) throw new HttpError(400, "LOCATION_REQUIRED", "Enter the hotel city.");
  if (kind === "product-selling" && (!sku || !capacity)) throw new HttpError(400, "INVENTORY_REQUIRED", "Enter a SKU and stock quantity.");
  if (kind === "healing-and-mental-health" && option === "custom" && !durationDays) {
    throw new HttpError(400, "DURATION_REQUIRED", "Enter the approved duration for the custom package.");
  }
  if (definition.verifiedPartner && (!partner || !partnerVerified)) {
    throw new HttpError(400, "PARTNER_REQUIRED", "Enter and verify the provider or partner before creating this listing.");
  }
  if (kind === "bank-loans" && !partnerUrl) throw new HttpError(400, "PARTNER_LINK_REQUIRED", "Enter the verified lender’s secure document portal.");
  const [row] = await db()<OfferingRow[]>`
    INSERT INTO service_offerings (_id, kind, option, title, description, base_paise, location, partner, partner_verified, partner_url,
      starts_at, capacity, sku, duration_days)
    VALUES (${newId()}, ${kind}, ${option}, ${title}, ${description}, ${basePaise}, ${location ?? null}, ${partner ?? null},
      ${partnerVerified ?? false}, ${partnerUrl ?? null}, ${startsAt ? new Date(startsAt) : null}, ${capacity ?? null},
      ${sku ?? null}, ${durationDays ?? null}) ON CONFLICT (sku) DO NOTHING RETURNING *
  `;
  if (!row) throw new HttpError(409, "SKU_EXISTS", "A listing already uses this SKU.");
  return offeringView(row, true);
}

export async function changeOffering(id: string, status: "published" | "archived") {
  const [row] = await db()<OfferingRow[]>`UPDATE service_offerings SET status = ${status} WHERE _id = ${id}
    AND (${status} = 'archived' OR starts_at IS NULL OR starts_at > now()) RETURNING *`;
  if (!row) throw new HttpError(409, "SERVICE_UNAVAILABLE", "This listing cannot change to that status.");
  return offeringView(row, true);
}

export async function changeStock(id: string, capacity: number) {
  const [row] = await db()<OfferingRow[]>`UPDATE service_offerings SET capacity = ${capacity}
    WHERE _id = ${id} AND kind = 'product-selling' RETURNING *`;
  if (!row) throw new HttpError(404, "SERVICE_NOT_FOUND", "This product listing is unavailable.");
  return offeringView(row, true);
}

function offerView({ _id, expiresAt, ...row }: OfferRow): ServiceOffer {
  return { ...row, id: _id, expiresAt: expiresAt.toISOString() };
}

export async function listOffers(staff = false) {
  const sql = db();
  const rows = await sql<OfferRow[]>`SELECT * FROM service_offers
    ${staff ? sql`` : sql`WHERE status = 'published' AND expires_at > now()`}
    ORDER BY expires_at, _id LIMIT 100`;
  return rows.map(offerView);
}

export async function createOffer(input: Omit<ServiceOffer, "id" | "status">) {
  const { code, title, description, kind, percent, expiresAt, maxUses } = input;
  const [row] = await db()<OfferRow[]>`INSERT INTO service_offers (_id, code, title, description, kind, percent, expires_at, max_uses)
    VALUES (${newId()}, ${code}, ${title}, ${description}, ${kind}, ${percent}, ${new Date(expiresAt)}, ${maxUses})
    ON CONFLICT (code) DO NOTHING RETURNING *`;
  if (!row) throw new HttpError(409, "OFFER_EXISTS", "This offer code is already in use.");
  return offerView(row);
}

export async function changeOffer(id: string, status: "published" | "archived") {
  const [row] = await db()<OfferRow[]>`UPDATE service_offers SET status = ${status} WHERE _id = ${id}
    AND (${status} = 'archived' OR expires_at > now()) RETURNING *`;
  if (!row) throw new HttpError(409, "OFFER_UNAVAILABLE", "This offer cannot change to that status.");
  return offerView(row);
}

export async function listSessions(offeringId: string, staff = false): Promise<ServiceSession[]> {
  const sql = db();
  return sql<ServiceSession[]>`SELECT s._id AS id, s.offering_id, s.starts_at, s.location
    FROM service_sessions s JOIN service_offerings o ON o._id = s.offering_id
    WHERE s.offering_id = ${offeringId} ${staff ? sql`AND s.starts_at <= now()` : sql`AND o.status = 'published' AND s.starts_at > now()`}
    ORDER BY s.starts_at ${staff ? sql`DESC` : sql`ASC`} LIMIT 60`;
}

export async function createSession(offeringId: string, startsAt: string, location: string): Promise<ServiceSession> {
  const [session] = await db()<ServiceSession[]>`INSERT INTO service_sessions (_id, offering_id, starts_at, location)
    SELECT ${newId()}, _id, ${new Date(startsAt)}, ${location} FROM service_offerings
    WHERE _id = ${offeringId} AND kind IN ('yoga-and-meditation', 'healing-and-mental-health') AND status <> 'archived'
    ON CONFLICT (offering_id, starts_at) DO NOTHING RETURNING _id AS id, offering_id, starts_at, location`;
  if (!session) throw new HttpError(409, "SESSION_UNAVAILABLE", "This session cannot be scheduled.");
  return session;
}
