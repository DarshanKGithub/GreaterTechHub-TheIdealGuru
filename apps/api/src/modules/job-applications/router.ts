import express, { type Request } from "express";
import { jobPackageOptions, jobResumeConsentVersion, type JobPackageOption, type MyJobApplications } from "@tig/contracts";
import { z } from "zod";
import { HttpError } from "../../http-error.js";
import { createBrowserAuth } from "../auth/browser-auth.js";
import { limit } from "../auth/rate-limit.js";
import { requireRoles } from "../auth/roles.js";
import type { AuthOptions } from "../auth/router.js";
import { validate } from "../auth/validation.js";
import type { CheckoutOptions } from "../checkout/razorpay.js";
import { renderResumePdf } from "../resumes/pdf.js";
import { consentedJobResume, jobApplication, myJobApplications, staffJobApplications,
  submitJobApplication, updateJobApplication, withdrawJobApplication } from "./applications.js";
import { createJobPackage, jobPackage, jobPackages, myJobPackageOrders, publishJobPackage } from "./packages.js";

const id = z.string().regex(/^[a-f0-9]{24}$/);
const text = (max: number) => z.string().trim().min(1).max(max);
const packageDraft = z.strictObject({
  option: z.custom<JobPackageOption>((value) => typeof value === "string" && Object.hasOwn(jobPackageOptions, value)),
  title: text(160), description: text(2500), validityDays: z.number().int().min(1).max(3650).optional(),
}).refine(({ option, validityDays }) => (option === "unlimited") === (validityDays !== undefined),
  "Set a validity period for an unlimited package.");
const publish = z.strictObject({ status: z.enum(["published", "archived"]) });
const application = z.strictObject({
  orderId: id, resumeId: id, resumeRevision: z.number().int().nonnegative(),
  company: text(160), role: text(160), consent: z.literal(jobResumeConsentVersion),
});
const progress = z.strictObject({ status: z.enum(["reviewing", "sent", "accepted", "rejected"]), note: text(1000).optional() });

export function jobApplicationsRouter(isReady: () => boolean, auth?: AuthOptions, checkout?: CheckoutOptions) {
  const router = express.Router();
  const browser = auth && createBrowserAuth(auth.origin, auth.accessKey);
  const mode = checkout?.mode ?? "live";
  const catalog = "/job-applications";
  const mine = "/me/job-applications";
  const admin = "/admin/job-applications";
  const paths = [catalog, mine, admin];
  router.use(paths, (_request, response, next) => {
    response.setHeader("Cache-Control", "private, no-store");
    if (!isReady()) throw new HttpError(503, "JOB_APPLICATIONS_UNAVAILABLE", "Job applications are temporarily unavailable.");
    next();
  });
  router.get(catalog, async (_request, response) => response.json({ data: await jobPackages(), meta: {} }));
  router.get(`${catalog}/:id`, async (request, response) =>
    response.json({ data: await jobPackage(validate(id, request.params.id)), meta: {} }));
  if (!browser) return router;
  const { signedInUser, requireCsrf } = browser;
  router.use(paths, requireCsrf, express.json({ limit: "12kb" }));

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
    const userId = await student(request);
    const input = validate(application, request.body);
    await limit("job-application-submit", userId, 30, 60_000);
    response.status(201).json({ data: await submitJobApplication(userId, mode, input), meta: {} });
  });
  router.get(mine, async (request, response) => {
    const userId = await student(request);
    const [orders, applications] = await Promise.all([myJobPackageOrders(userId, mode), myJobApplications(userId, mode)]);
    response.json({ data: { orders, applications } satisfies MyJobApplications, meta: {} });
  });
  router.get(`${mine}/:id`, async (request, response) =>
    response.json({ data: await jobApplication(await student(request), mode, validate(id, request.params.id)), meta: {} }));
  router.post(`${mine}/:id/withdraw`, async (request, response) =>
    response.json({ data: await withdrawJobApplication(validate(id, request.params.id), await student(request), mode), meta: {} }));

  router.get(`${admin}/packages`, async (_request, response) => response.json({ data: await jobPackages(true), meta: {} }));
  router.post(`${admin}/packages`, async (request, response) =>
    response.status(201).json({ data: await createJobPackage(validate(packageDraft, request.body)), meta: {} }));
  router.patch(`${admin}/packages/:id`, async (request, response) => {
    const { status } = validate(publish, request.body);
    response.json({ data: await publishJobPackage(validate(id, request.params.id), status), meta: {} });
  });
  router.get(`${admin}/requests`, async (_request, response) =>
    response.json({ data: await staffJobApplications(mode), meta: {} }));
  router.get(`${admin}/requests/:id`, async (request, response) =>
    response.json({ data: await jobApplication(null, mode, validate(id, request.params.id)), meta: {} }));
  router.patch(`${admin}/requests/:id`, async (request, response) => {
    const { status, note } = validate(progress, request.body);
    response.json({ data: await updateJobApplication(validate(id, request.params.id), response.locals.actorId, mode, status, note), meta: {} });
  });
  router.get(`${admin}/requests/:id/resume/pdf`, async (request, response) => {
    await limit("job-resume-export", response.locals.actorId, 30, 60_000);
    const resume = await consentedJobResume(validate(id, request.params.id), mode);
    response.attachment("submitted-resume.pdf").send(await renderResumePdf(resume));
  });
  return router;
}
