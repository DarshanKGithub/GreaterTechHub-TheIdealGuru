import { serviceKinds, type ServiceKind } from "@tig/contracts";
import express from "express";
import QRCode from "qrcode";
import { z } from "zod";
import { HttpError } from "../../http-error.js";
import { createBrowserAuth } from "../auth/browser-auth.js";
import { limit } from "../auth/rate-limit.js";
import { requireRoles } from "../auth/roles.js";
import type { AuthOptions } from "../auth/router.js";
import { validate } from "../auth/validation.js";
import type { CheckoutOptions } from "../checkout/razorpay.js";
import { changeOffer, changeOffering, changeStock, createOffer, createOffering, createSession, listOfferings, listOffers,
  listSessions, readOffering } from "./catalog.js";
import { cancelServiceRequest, checkInTicket, createRequest, createServiceOrder, issueQuote, listRequests, readRequest,
  recordAttendance, recordHospitalBenefit, updateFulfilment } from "./requests.js";

const id = z.string().regex(/^[a-f0-9]{24}$/);
const kind = z.custom<ServiceKind>((value) => serviceKinds.includes(value as ServiceKind), "Select an available service.");
const text = (max: number) => z.string().trim().min(1).max(max).refine((value) => !value.includes("\u0000"), "Enter plain text.");
const count = (max: number) => z.number().int().min(1).max(max);
const money = z.number().int().min(100).max(50_000_000);
const timestamp = z.iso.datetime({ offset: true });
const status = z.strictObject({ status: z.enum(["published", "archived"]) });
const ticketCode = z.string().trim().toUpperCase().regex(/^[A-F0-9]{20}$/, "Enter the confirmation code.");
const offeringDraft = z.strictObject({
  kind, option: text(40), title: text(120), description: text(2500), location: text(180).optional(),
  partner: text(180).optional(), partnerVerified: z.boolean().optional(),
  partnerUrl: z.url().max(500).refine((value) => {
    if (!URL.canParse(value)) return false;
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  }, "Enter a secure HTTPS portal URL.").optional(),
  startsAt: timestamp.optional(), capacity: count(10000).optional(), basePaise: money.optional(),
  sku: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{1,60}$/).optional(), durationDays: count(365).optional(),
});
const requestForm = z.strictObject({
  offeringId: id, quantity: count(20), consent: z.boolean(), from: text(180).optional(), destination: text(180).optional(),
  startsOn: z.iso.date().optional(), endsOn: z.iso.date().optional(), guests: count(40).optional(), shippingAddress: text(500).optional(),
});
const promoCode = z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,24}$/, "Enter a valid offer code.");
const offerDraft = z.strictObject({
  kind, title: text(120), description: text(500), code: promoCode, percent: count(90), maxUses: count(10000),
  expiresAt: timestamp.refine((value) => Date.parse(value) > Date.now(), "Choose a future expiry."),
});
const quoteForm = z.strictObject({
  partnerPaise: z.number().int().min(0).max(50_000_000), feePaise: z.number().int().min(0).max(5_000_000), note: text(500),
});
const actionForm = z.discriminatedUnion("action", [
  z.strictObject({ action: z.enum(["complete", "cancel"]) }), z.strictObject({ action: z.literal("ship"), tracking: text(160) }),
  z.strictObject({ action: z.literal("attendance"), sessionId: id }),
  z.strictObject({ action: z.literal("hospital-benefit"), code: ticketCode, reference: text(150), eligiblePaise: money }),
]);

export function servicesRouter(isReady: () => boolean, auth?: AuthOptions, checkout?: CheckoutOptions) {
  const router = express.Router();
  const browse = "/services";
  const mine = "/me/services";
  const admin = "/admin/services";
  const mode = checkout?.mode ?? "live";
  const send = (data: unknown) => ({ data, meta: {} });
  router.use([browse, mine, admin], (_request, response, next) => {
    response.setHeader("Cache-Control", "no-store");
    if (!isReady()) throw new HttpError(503, "SERVICES_UNAVAILABLE", "Services are temporarily unavailable.");
    next();
  });

  router.get(`${browse}/catalog/:kind`, async (request, response) =>
    response.json(send(await listOfferings(validate(kind, request.params.kind)))));
  router.get(`${browse}/catalog/:kind/:id`, async (request, response) =>
    response.json(send(await readOffering(validate(kind, request.params.kind), validate(id, request.params.id)))));
  router.get(`${browse}/promotions`, async (_request, response) => response.json(send(await listOffers())));
  router.get(`${browse}/schedule/:id`, async (request, response) =>
    response.json(send(await listSessions(validate(id, request.params.id)))));
  if (!auth) return router;

  const { signedInUser, requireCsrf } = createBrowserAuth(auth.origin, auth.accessKey);
  router.use([mine, admin], requireCsrf, express.json({ limit: "12kb" }));
  router.use(admin, async (request, response, next) => {
    const actor = await signedInUser(request);
    requireRoles(actor, "super_admin");
    response.locals.actorId = actor._id;
    next();
  });

  router.get(mine, async (request, response) => response.json(send(await listRequests((await signedInUser(request))._id, mode))));
  router.post(mine, async (request, response) => {
    const user = await signedInUser(request);
    await limit("service-request", user._id, 30, 60_000);
    response.status(201).json(send(await createRequest(user._id, mode, validate(requestForm, request.body))));
  });
  router.post(`${mine}/:id/accept`, async (request, response) => {
    const user = await signedInUser(request);
    if (!checkout) throw new HttpError(503, "CHECKOUT_UNAVAILABLE", "Payments are temporarily unavailable.");
    const { revision, code } = validate(z.strictObject({ revision: count(2_147_483_647), code: promoCode.optional() }), request.body);
    await limit("service-checkout", user._id, 20, 60_000);
    const orderId = await createServiceOrder(validate(id, request.params.id), user._id, mode, revision, code);
    response.json(send({ orderId }));
  });
  router.post(`${mine}/:id/cancel`, async (request, response) =>
    response.json(send(await cancelServiceRequest(validate(id, request.params.id), (await signedInUser(request))._id, mode))));
  router.get(`${mine}/:id/ticket`, async (request, response) => {
    const record = await readRequest(validate(id, request.params.id), (await signedInUser(request))._id, mode);
    if (record.kind !== "events" || record.status !== "active" || !record.code) {
      throw new HttpError(404, "TICKET_NOT_FOUND", "No valid ticket was found.");
    }
    response.type("image/svg+xml").send(await QRCode.toString(record.code, { type: "svg" }));
  });

  router.get(`${admin}/catalog/:kind`, async (request, response) =>
    response.json(send(await listOfferings(validate(kind, request.params.kind), true))));
  router.post(`${admin}/catalog`, async (request, response) =>
    response.status(201).json(send(await createOffering(validate(offeringDraft, request.body)))));
  router.patch(`${admin}/catalog/:id`, async (request, response) =>
    response.json(send(await changeOffering(validate(id, request.params.id), validate(status, request.body).status))));
  router.put(`${admin}/catalog/:id/stock`, async (request, response) => {
    const { capacity } = validate(z.strictObject({ capacity: z.number().int().min(0).max(10000) }), request.body);
    response.json(send(await changeStock(validate(id, request.params.id), capacity)));
  });
  router.get(`${admin}/catalog/:id/schedule`, async (request, response) =>
    response.json(send(await listSessions(validate(id, request.params.id), true))));
  router.post(`${admin}/catalog/:id/schedule`, async (request, response) => {
    const { startsAt, location } = validate(z.strictObject({
      startsAt: timestamp.refine((value) => Date.parse(value) > Date.now(), "Choose a future session time."), location: text(180),
    }), request.body);
    response.status(201).json(send(await createSession(validate(id, request.params.id), startsAt, location)));
  });
  router.get(`${admin}/requests`, async (_request, response) => response.json(send(await listRequests(null, mode))));
  router.put(`${admin}/requests/:id/quote`, async (request, response) =>
    response.json(send(await issueQuote(validate(id, request.params.id), mode, validate(quoteForm, request.body)))));
  router.patch(`${admin}/requests/:id`, async (request, response) => {
    const requestId = validate(id, request.params.id);
    const input = validate(actionForm, request.body);
    const actor = response.locals.actorId;
    if (input.action === "attendance") {
      await recordAttendance(requestId, mode, actor, input.sessionId);
      response.status(204).end();
    } else if (input.action === "hospital-benefit") {
      response.json(send(await recordHospitalBenefit(requestId, mode, actor, input.code, input.reference, input.eligiblePaise)));
    } else if (input.action === "cancel") {
      response.json(send(await cancelServiceRequest(requestId, null, mode)));
    } else {
      response.json(send(await updateFulfilment(requestId, mode, input.action, input.action === "ship" ? input.tracking : undefined)));
    }
  });
  router.post(`${admin}/check-in`, async (request, response) => {
    const { code } = validate(z.strictObject({ code: ticketCode }), request.body);
    response.json(send(await checkInTicket(code, mode)));
  });
  router.get(`${admin}/promotions`, async (_request, response) => response.json(send(await listOffers(true))));
  router.post(`${admin}/promotions`, async (request, response) =>
    response.status(201).json(send(await createOffer(validate(offerDraft, request.body)))));
  router.patch(`${admin}/promotions/:id`, async (request, response) =>
    response.json(send(await changeOffer(validate(id, request.params.id), validate(status, request.body).status))));
  return router;
}
