import express, { type Request } from "express";
import type { PaymentMode } from "@tig/contracts";
import { HttpError } from "../../http-error.js";
import { createBrowserAuth } from "../auth/browser-auth.js";
import { limit } from "../auth/rate-limit.js";
import { requireRoles } from "../auth/roles.js";
import type { AuthOptions } from "../auth/router.js";
import { validate } from "../auth/validation.js";
import { hasPaidMembership, requiresMemberOnboarding } from "../dashboards/onboarding.js";
import { renderResumePdf } from "./pdf.js";
import { createResume, deleteResume, duplicateResume, listResumes, readResume, updateResume } from "./service.js";
import { exportRevision, newResume, resumeId, resumeUpdate } from "./validation.js";

export function resumeRouter(isReady: () => boolean, auth?: AuthOptions, mode: PaymentMode = "live") {
  const router = express.Router();
  router.use("/resumes", (_request, response, next) => {
    response.setHeader("Cache-Control", "private, no-store");
    if (!auth || !isReady()) throw new HttpError(503, "RESUME_UNAVAILABLE", "The resume builder is currently unavailable.");
    next();
  });
  if (!auth) return router;
  const { requireCsrf, signedInUser } = createBrowserAuth(auth.origin, auth.accessKey);
  router.use("/resumes", requireCsrf, express.json({ limit: "384kb" }));

  async function student(request: Request) {
    const user = await signedInUser(request);
    requireRoles(user, "student");
    if (requiresMemberOnboarding(user) && !await hasPaidMembership(user._id, mode)) {
      throw new HttpError(403, "MEMBERSHIP_PAYMENT_REQUIRED", "Complete your membership payment to use the resume builder.");
    }
    return user;
  }

  router.get("/resumes", async (request, response) => {
    const user = await student(request);
    response.json({ data: await listResumes(user._id), meta: {} });
  });

  router.post("/resumes", async (request, response) => {
    const user = await student(request);
    const { title } = validate(newResume, request.body);
    await limit("create-resume", user._id.toString(), 30, 60_000);
    response.status(201).json({ data: await createResume(user, title), meta: {} });
  });

  router.get("/resumes/:id", async (request, response) => {
    const user = await student(request);
    response.json({ data: await readResume(user._id, validate(resumeId, request.params.id)), meta: {} });
  });

  router.post("/resumes/:id/duplicate", async (request, response) => {
    const user = await student(request);
    const id = validate(resumeId, request.params.id);
    const { title } = validate(newResume, request.body);
    await limit("create-resume", user._id, 30, 60_000);
    response.status(201).json({ data: await duplicateResume(user._id, id, title), meta: {} });
  });

  router.patch("/resumes/:id", async (request, response) => {
    const user = await student(request);
    const id = validate(resumeId, request.params.id);
    response.json({ data: await updateResume(user._id, id, validate(resumeUpdate, request.body)), meta: {} });
  });

  router.delete("/resumes/:id", async (request, response) => {
    const user = await student(request);
    await deleteResume(user._id, validate(resumeId, request.params.id));
    response.status(204).end();
  });

  router.get("/resumes/:id/pdf", async (request, response) => {
    const user = await student(request);
    const resume = await readResume(user._id, validate(resumeId, request.params.id));
    const revision = validate(exportRevision, request.query.revision);
    if (revision !== undefined && revision !== resume.revision) {
      throw new HttpError(409, "RESUME_CHANGED", "This resume changed in another tab or device. Reload the saved version before exporting.");
    }
    await limit("export-resume", user._id.toString(), 20, 60_000);
    const pdf = await renderResumePdf(resume);
    response.attachment("resume.pdf").send(pdf);
  });

  return router;
}
