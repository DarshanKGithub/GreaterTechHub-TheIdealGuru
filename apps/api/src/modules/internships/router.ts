import express, { type Request } from "express";
import { internshipOptions, type InternshipOption } from "@tig/contracts";
import { z } from "zod";
import { HttpError } from "../../http-error.js";
import { createBrowserAuth } from "../auth/browser-auth.js";
import { limit } from "../auth/rate-limit.js";
import { requireRoles } from "../auth/roles.js";
import type { AuthOptions } from "../auth/router.js";
import { validate } from "../auth/validation.js";
import type { CheckoutOptions } from "../checkout/razorpay.js";
import { applyForInternship, internshipApplication, listingApplications, myInternships, reviewInternshipApplication,
  staffInternshipApplication, withdrawInternship } from "./applications.js";
import { createInternshipListing, internshipListing, internshipListings, publishInternshipListing, verifyInternshipListing } from "./catalog.js";
import { acceptAssignment, assignPlacement, completeInternship, createAssignment, internshipProgress, recordAttendance, submitAssignment } from "./progress.js";

const objectId = z.string().regex(/^[a-f0-9]{24}$/);
const text = (max: number, min = 1) => z.string().trim().min(min).max(max);
const listingForm = z.strictObject({
  title: text(160), organization: text(160), description: text(2500), eligibility: text(1200),
  deadline: z.iso.datetime({ offset: true }),
  option: z.custom<InternshipOption>((input) => typeof input === "string" && Object.hasOwn(internshipOptions, input)),
});
const applyForm = z.strictObject({ listingId: objectId, statement: text(2000, 10), confirmsEligibility: z.literal(true) });
const publicationForm = z.strictObject({ status: z.enum(["published", "archived"]) });
const reviewForm = z.strictObject({ status: z.enum(["approved", "rejected"]) });
const placementForm = z.strictObject({ startsOn: z.iso.date(), mentor: text(160), instructions: text(1500) });
const attendanceForm = z.strictObject({ day: z.iso.date(), status: z.enum(["present", "absent", "excused"]) });
const assignmentForm = z.strictObject({ title: text(160), instructions: text(1500) });
const submissionForm = z.strictObject({ submission: text(3000) });

export function internshipsRouter(isReady: () => boolean, auth?: AuthOptions, checkout?: CheckoutOptions) {
  const router = express.Router();
  const browser = auth && createBrowserAuth(auth.origin, auth.accessKey);
  const mode = checkout?.mode ?? "live";
  const catalog = "/internships";
  const mine = "/me/internships";
  const admin = "/admin/internships";
  const staffApplication = `${admin}/applications/:id`;
  const paths = [catalog, mine, admin];
  router.use(paths, (_request, response, next) => {
    response.setHeader("Cache-Control", "private, no-store");
    if (!isReady()) throw new HttpError(503, "INTERNSHIPS_UNAVAILABLE", "Internship services are temporarily unavailable.");
    next();
  });
  router.get(catalog, async (_request, response) => response.json({ data: await internshipListings(), meta: {} }));
  router.get(`${catalog}/:id`, async (request, response) =>
    response.json({ data: await internshipListing(validate(objectId, request.params.id)), meta: {} }));
  if (!browser) return router;
  const { signedInUser, requireCsrf } = browser;
  router.use(paths, requireCsrf, express.json({ limit: "20kb" }));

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
  router.post(`${catalog}/requests`, async (request, response) => {
    const user = await student(request);
    const { listingId, statement } = validate(applyForm, request.body);
    await limit("internship-application", user, 15, 60_000);
    response.status(201).json({ data: await applyForInternship(user, listingId, statement, mode), meta: {} });
  });
  router.get(mine, async (request, response) =>
    response.json({ data: await myInternships(await student(request), mode), meta: {} }));
  router.get(`${mine}/:id`, async (request, response) =>
    response.json({ data: await internshipApplication(await student(request), mode, validate(objectId, request.params.id)), meta: {} }));
  router.post(`${mine}/:id/withdraw`, async (request, response) =>
    response.json({ data: await withdrawInternship(await student(request), validate(objectId, request.params.id), mode), meta: {} }));
  router.get(`${mine}/:id/progress`, async (request, response) => {
    const user = await student(request);
    response.json({ data: await internshipProgress(validate(objectId, request.params.id), mode, user), meta: {} });
  });
  router.put(`${mine}/:id/assignments/:assignmentId`, async (request, response) => {
    const user = await student(request);
    const { submission } = validate(submissionForm, request.body);
    response.json({ data: await submitAssignment(validate(objectId, request.params.id),
      validate(objectId, request.params.assignmentId), mode, user, submission), meta: {} });
  });

  router.get(`${admin}/listings`, async (_request, response) => response.json({ data: await internshipListings(true), meta: {} }));
  router.post(`${admin}/listings`, async (request, response) =>
    response.status(201).json({ data: await createInternshipListing(validate(listingForm, request.body)), meta: {} }));
  router.get(`${admin}/listings/:id`, async (request, response) =>
    response.json({ data: await internshipListing(validate(objectId, request.params.id), true), meta: {} }));
  router.post(`${admin}/listings/:id/verify`, async (request, response) =>
    response.json({ data: await verifyInternshipListing(validate(objectId, request.params.id), response.locals.actorId), meta: {} }));
  router.patch(`${admin}/listings/:id`, async (request, response) => {
    const { status } = validate(publicationForm, request.body);
    response.json({ data: await publishInternshipListing(validate(objectId, request.params.id), status), meta: {} });
  });
  router.get(`${admin}/listings/:id/applications`, async (request, response) =>
    response.json({ data: await listingApplications(validate(objectId, request.params.id), mode), meta: {} }));
  router.get(staffApplication, async (request, response) =>
    response.json({ data: await staffInternshipApplication(validate(objectId, request.params.id), mode), meta: {} }));
  router.patch(staffApplication, async (request, response) => {
    const { status } = validate(reviewForm, request.body);
    response.json({ data: await reviewInternshipApplication(validate(objectId, request.params.id), status, mode), meta: {} });
  });
  router.post(`${staffApplication}/withdraw`, async (request, response) =>
    response.json({ data: await withdrawInternship(null, validate(objectId, request.params.id), mode), meta: {} }));
  router.post(`${staffApplication}/placement`, async (request, response) =>
    response.json({ data: await assignPlacement(validate(objectId, request.params.id), mode, validate(placementForm, request.body)), meta: {} }));
  router.get(`${staffApplication}/progress`, async (request, response) =>
    response.json({ data: await internshipProgress(validate(objectId, request.params.id), mode, null), meta: {} }));
  router.put(`${staffApplication}/attendance`, async (request, response) =>
    response.json({ data: await recordAttendance(validate(objectId, request.params.id), mode, response.locals.actorId,
      validate(attendanceForm, request.body)), meta: {} }));
  router.post(`${staffApplication}/assignments`, async (request, response) =>
    response.status(201).json({ data: await createAssignment(validate(objectId, request.params.id), mode,
      validate(assignmentForm, request.body)), meta: {} }));
  router.post(`${staffApplication}/assignments/:assignmentId/accept`, async (request, response) =>
    response.json({ data: await acceptAssignment(validate(objectId, request.params.id),
      validate(objectId, request.params.assignmentId), mode), meta: {} }));
  router.post(`${staffApplication}/complete`, async (request, response) =>
    response.json({ data: await completeInternship(validate(objectId, request.params.id), mode), meta: {} }));
  return router;
}
