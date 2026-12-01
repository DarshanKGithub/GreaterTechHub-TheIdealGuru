import express, { type Request } from "express";
import { studyAbroadMilestones, type StudyService } from "@tig/contracts";
import { z } from "zod";
import { HttpError } from "../../http-error.js";
import { createBrowserAuth } from "../auth/browser-auth.js";
import { limit } from "../auth/rate-limit.js";
import { requireRoles } from "../auth/roles.js";
import type { AuthOptions } from "../auth/router.js";
import { validate } from "../auth/validation.js";
import type { CheckoutOptions } from "../checkout/razorpay.js";
import { cancelStudyAbroad, myStudyCases, readStudyCase, requestStudyAbroad, staffStudyCases, type StudyCaseStaffAccess } from "./cases.js";
import { createStudyAbroadOffering, publishStudyAbroadOffering, studyAbroadOffering, studyAbroadOfferings, updateStudyAbroadOffering } from "./catalog.js";
import { assignStudyManager, moveStudyMilestone, recordChecklistReadiness, reviewStudyChecklist, studyAbroadManagers } from "./progress.js";

const id = z.string().regex(/^[a-f0-9]{24}$/);
const text = (max: number) => z.string().trim().min(1).max(max);
const offeringForm = z.strictObject({
  university: text(160), country: text(100), program: text(160), description: text(2500),
  checklist: z.array(z.strictObject({ label: text(160), required: z.boolean() })).min(1).max(16)
    .refine((items) => new Set(items.map(({ label }) => label.normalize("NFKC").toLowerCase())).size === items.length,
      "Each checklist item needs a distinct label."),
});
const indiaOfferingForm = offeringForm.omit({ country: true }).extend({
  admission: z.strictObject({ city: text(100), state: text(100), eligibility: text(1500), guidance: text(2500) }),
  deadline: z.iso.datetime({ offset: true }),
}).transform((input) => ({ ...input, country: "India" }));
const discovery = z.strictObject({ q: z.string().trim().max(120).optional(), state: z.string().trim().max(100).optional() });
const publication = z.strictObject({ status: z.enum(["published", "archived"]) });
const requestForm = z.strictObject({ offeringId: id });
const readinessForm = z.strictObject({ ready: z.boolean() });
const assignForm = z.strictObject({ managerId: id });
const itemReview = z.strictObject({ status: z.enum(["accepted", "changes_requested"]), note: text(1000).optional() })
  .refine(({ status, note }) => status !== "changes_requested" || !!note, "Explain which changes are needed.");
const advance = z.strictObject({ milestone: z.enum(studyAbroadMilestones), note: text(1000).optional() })
  .refine(({ milestone, note }) => milestone !== "decision_recorded" || !!note, "Record the admission decision for the student.");

export function studyAbroadRouter(isReady: () => boolean, auth?: AuthOptions, checkout?: CheckoutOptions, service: StudyService = "study-abroad") {
  const router = express.Router();
  const browser = auth && createBrowserAuth(auth.origin, auth.accessKey);
  const mode = checkout?.mode ?? "live";
  const catalog = `/${service}`;
  const mine = `/me${catalog}`;
  const admin = `/admin${catalog}`;
  const staff = `/staff${catalog}`;
  const offeringInput = (body: unknown) => service === "study-in-india" ? validate(indiaOfferingForm, body) : validate(offeringForm, body);
  const paths = [catalog, mine, admin, staff];
  router.use(paths, (_request, response, next) => {
    response.setHeader("Cache-Control", "private, no-store");
    if (!isReady()) throw new HttpError(503, "STUDY_ABROAD_UNAVAILABLE", "Admission services are currently unavailable.");
    next();
  });
  router.get(catalog, async (request, response) => response.json({
    data: await studyAbroadOfferings(service, false, undefined, service === "study-in-india" ? validate(discovery, request.query) : {}), meta: {},
  }));
  router.get(`${catalog}/:id`, async (request, response) =>
    response.json({ data: await studyAbroadOffering(validate(id, request.params.id), service), meta: {} }));
  if (!browser) return router;
  const { requireCsrf, signedInUser } = browser;
  router.use(paths, requireCsrf, express.json({ limit: "24kb" }));

  async function student(request: Request) {
    const user = await signedInUser(request);
    requireRoles(user, "student");
    return user._id;
  }
  async function caseStaff(request: Request): Promise<{ actor: string; access: StudyCaseStaffAccess }> {
    const user = await signedInUser(request);
    requireRoles(user, "admin", "super_admin", "counsellor");
    const adminAccess = user.roles.includes("admin") || user.roles.includes("super_admin");
    return { actor: user._id, access: adminAccess ? { kind: "admin" } : { kind: "manager", userId: user._id } };
  }
  router.use(admin, async (request, response, next) => {
    const user = await signedInUser(request);
    requireRoles(user, "admin", "super_admin");
    response.locals.actorId = user._id;
    next();
  });
  router.post(`${catalog}/requests`, async (request, response) => {
    const user = await student(request);
    if (!checkout) throw new HttpError(503, "CHECKOUT_UNAVAILABLE", "Payments are currently unavailable.");
    const { offeringId } = validate(requestForm, request.body);
    await limit(`${service}-request`, user, 15, 60_000);
    response.status(201).json({ data: await requestStudyAbroad(user, offeringId, checkout.mode, service), meta: {} });
  });
  router.get(mine, async (request, response) => response.json({ data: await myStudyCases(await student(request), mode, service), meta: {} }));
  router.get(`${mine}/:id`, async (request, response) => response.json({
    data: await readStudyCase({ kind: "student", userId: await student(request) }, mode, validate(id, request.params.id), service), meta: {},
  }));
  router.post(`${mine}/:id/cancel`, async (request, response) =>
    response.json({ data: await cancelStudyAbroad(await student(request), validate(id, request.params.id), mode, service), meta: {} }));
  router.put(`${mine}/:id/checklist/:itemId`, async (request, response) => {
    const user = await student(request);
    const { ready } = validate(readinessForm, request.body);
    response.json({ data: await recordChecklistReadiness(validate(id, request.params.id), validate(id, request.params.itemId), ready, user, mode, service), meta: {} });
  });

  router.get(`${admin}/offerings`, async (_request, response) => response.json({ data: await studyAbroadOfferings(service, true), meta: {} }));
  router.post(`${admin}/offerings`, async (request, response) =>
    response.status(201).json({ data: await createStudyAbroadOffering(offeringInput(request.body), service), meta: {} }));
  router.get(`${admin}/offerings/:id`, async (request, response) =>
    response.json({ data: await studyAbroadOffering(validate(id, request.params.id), service, true), meta: {} }));
  router.put(`${admin}/offerings/:id`, async (request, response) => response.json({
    data: await updateStudyAbroadOffering(validate(id, request.params.id), offeringInput(request.body), service), meta: {},
  }));
  router.patch(`${admin}/offerings/:id`, async (request, response) => {
    const { status } = validate(publication, request.body);
    response.json({ data: await publishStudyAbroadOffering(validate(id, request.params.id), status, service), meta: {} });
  });
  router.get(`${admin}/managers`, async (_request, response) => response.json({ data: await studyAbroadManagers(), meta: {} }));
  router.post(`${admin}/cases/:id/manager`, async (request, response) => {
    const { managerId } = validate(assignForm, request.body);
    response.json({ data: await assignStudyManager(validate(id, request.params.id), managerId, response.locals.actorId, mode, service), meta: {} });
  });
  router.get(`${staff}/cases`, async (request, response) => {
    const { access } = await caseStaff(request);
    response.json({ data: await staffStudyCases(access, mode, service), meta: {} });
  });
  router.get(`${staff}/cases/:id`, async (request, response) => {
    const { access } = await caseStaff(request);
    response.json({ data: await readStudyCase(access, mode, validate(id, request.params.id), service), meta: {} });
  });
  router.patch(`${staff}/cases/:id/checklist/:itemId`, async (request, response) => {
    const { access } = await caseStaff(request);
    const { status, note } = validate(itemReview, request.body);
    response.json({ data: await reviewStudyChecklist(validate(id, request.params.id), validate(id, request.params.itemId),
      status, note, access, mode, service), meta: {} });
  });
  router.patch(`${staff}/cases/:id/milestone`, async (request, response) => {
    const { actor, access } = await caseStaff(request);
    const { milestone, note } = validate(advance, request.body);
    response.json({ data: await moveStudyMilestone(validate(id, request.params.id), milestone, actor, note, access, mode, service), meta: {} });
  });
  return router;
}
