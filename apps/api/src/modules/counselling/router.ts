import express, { type Request } from "express";
import { counsellingOptions } from "@tig/contracts";
import { z } from "zod";
import { HttpError } from "../../http-error.js";
import { createBrowserAuth } from "../auth/browser-auth.js";
import { limit } from "../auth/rate-limit.js";
import { requireRoles } from "../auth/roles.js";
import type { AuthOptions } from "../auth/router.js";
import { validate } from "../auth/validation.js";
import type { CheckoutOptions } from "../checkout/razorpay.js";
import { cancelBooking, completeBooking, holdBooking, myBookings, offeringBookings } from "./bookings.js";
import { changePublication, createCounsellor, createOffering, createSlot, listCounsellors, listOfferings, listSlots, offeringDetail, verifyCounsellor } from "./catalog.js";

const id = z.string().regex(/^[a-f0-9]{24}$/);
const text = (max: number) => z.string().trim().min(1).max(max);
const counsellorForm = z.strictObject({ name: text(120), credentials: text(500) });
const offeringForm = z.strictObject({
  counsellorId: id, title: text(160), description: text(2500),
  option: z.custom<keyof typeof counsellingOptions>((value) => typeof value === "string" && Object.hasOwn(counsellingOptions, value)),
});
const slotForm = z.strictObject({
  startsAt: z.iso.datetime({ offset: true }), endsAt: z.iso.datetime({ offset: true }),
  capacity: z.number().int().min(1).max(100), appointmentDetails: text(1000),
});
const reservationForm = z.strictObject({ offeringId: id, slotId: id });
const publication = z.strictObject({ status: z.enum(["published", "archived"]) });

export function counsellingRouter(isReady: () => boolean, auth?: AuthOptions, checkout?: CheckoutOptions) {
  const router = express.Router();
  const browser = auth && createBrowserAuth(auth.origin, auth.accessKey);
  const path = "/career-counselling";
  const admin = "/admin/career-counselling";
  router.use([path, "/me/career-counselling", "/bookings", "/providers", admin], (_request, response, next) => {
    response.setHeader("Cache-Control", "private, no-store");
    if (!isReady()) throw new HttpError(503, "COUNSELLING_UNAVAILABLE", "Counselling is currently unavailable.");
    next();
  });

  router.get(path, async (_request, response) => {
    response.json({ data: await listOfferings(false), meta: {} });
  });
  router.get(`${path}/:id`, async (request, response) => {
    response.json({ data: await offeringDetail(validate(id, request.params.id)), meta: {} });
  });
  router.get("/providers/:id/slots", async (request, response) => {
    response.json({ data: await listSlots({ counsellorId: validate(id, request.params.id) }), meta: {} });
  });
  if (!browser) return router;
  const { signedInUser } = browser;

  router.use([path, "/bookings", admin], browser.requireCsrf, express.json({ limit: "12kb" }));
  async function student(request: Request) {
    const user = await signedInUser(request);
    requireRoles(user, "student");
    return user._id;
  }
  router.use(admin, async (request, response, next) => {
    const user = await signedInUser(request);
    requireRoles(user, "admin", "super_admin");
    response.locals.actorId = user._id;
    next();
  });

  async function reserve(request: Request) {
    const userId = await student(request);
    if (!checkout) throw new HttpError(503, "CHECKOUT_UNAVAILABLE", "Payments are currently unavailable.");
    const { offeringId, slotId } = validate(reservationForm, request.body);
    await limit("hold-booking", userId, 15, 60_000);
    return holdBooking(userId, offeringId, slotId, checkout.mode);
  }
  router.post([`${path}/requests`, "/bookings"], async (request, response) => {
    response.status(201).json({ data: await reserve(request), meta: {} });
  });
  router.get("/me/career-counselling", async (request, response) => {
    response.json({ data: await myBookings(await student(request), checkout?.mode ?? "live"), meta: {} });
  });
  router.post("/bookings/:id/cancel", async (request, response) => {
    response.json({ data: await cancelBooking(await student(request), validate(id, request.params.id)), meta: {} });
  });

  router.get(`${admin}/counsellors`, async (_request, response) => {
    response.json({ data: await listCounsellors(), meta: {} });
  });
  router.post(`${admin}/counsellors`, async (request, response) => {
    const { name, credentials } = validate(counsellorForm, request.body);
    response.status(201).json({ data: await createCounsellor(name, credentials), meta: {} });
  });
  router.post(`${admin}/counsellors/:id/verify`, async (request, response) => {
    response.json({ data: await verifyCounsellor(validate(id, request.params.id), response.locals.actorId), meta: {} });
  });
  router.get(`${admin}/offerings`, async (_request, response) => {
    response.json({ data: await listOfferings(true), meta: {} });
  });
  router.post(`${admin}/offerings`, async (request, response) => {
    response.status(201).json({ data: await createOffering(validate(offeringForm, request.body)), meta: {} });
  });
  router.get(`${admin}/offerings/:id`, async (request, response) => {
    response.json({ data: await offeringDetail(validate(id, request.params.id), true), meta: {} });
  });
  router.patch(`${admin}/offerings/:id`, async (request, response) => {
    const { status } = validate(publication, request.body);
    response.json({ data: await changePublication(validate(id, request.params.id), status), meta: {} });
  });
  router.post(`${admin}/offerings/:id/slots`, async (request, response) => {
    response.status(201).json({ data: await createSlot(validate(id, request.params.id), validate(slotForm, request.body)), meta: {} });
  });
  router.get(`${admin}/offerings/:id/bookings`, async (request, response) => {
    response.json({ data: await offeringBookings(validate(id, request.params.id)), meta: {} });
  });
  router.post(`${admin}/offerings/:id/bookings/:bookingId/complete`, async (request, response) => {
    response.json({ data: await completeBooking(validate(id, request.params.id), validate(id, request.params.bookingId)), meta: {} });
  });
  return router;
}
