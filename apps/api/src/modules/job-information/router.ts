import express, { type Request } from "express";
import { jobEmploymentTypes, jobSectors } from "@tig/contracts";
import { z } from "zod";
import { HttpError } from "../../http-error.js";
import { createBrowserAuth } from "../auth/browser-auth.js";
import { limit } from "../auth/rate-limit.js";
import { requireRoles } from "../auth/roles.js";
import type { AuthOptions } from "../auth/router.js";
import { validate } from "../auth/validation.js";
import { changeVacancyPublication, createVacancy, editVacancy, jobVacancy, jobVacancies, removeSavedVacancy,
  saveVacancy, savedVacancies, savedVacancy, vacancyId } from "./service.js";

const sector = z.enum(jobSectors);
const employmentType = z.enum(jobEmploymentTypes);
const cursor = z.string().regex(/^[a-zA-Z0-9_-]{1,256}$/).optional();
const text = (max: number) => z.string().trim().min(1).max(max);
const sourceUrl = z.string().trim().max(2048).transform((value, context) => {
  try {
    const url = new URL(value);
    if (/^https?:\/\//i.test(value) && !url.username && !url.password) return url.href;
  } catch {
    // Invalid URLs receive the same validation response as unsupported protocols.
  }
  context.addIssue({ code: "custom", message: "Enter a valid HTTP or HTTPS source link without credentials." });
  return z.NEVER;
});
const vacancy = z.strictObject({
  title: text(160), organization: text(160), sector, employmentType, location: text(160),
  description: text(3000), eligibility: text(2000), deadline: z.iso.datetime({ offset: true }), sourceUrl,
});
const revision = z.number().int().nonnegative();
const vacancyEdit = vacancy.extend({ revision });
const publication = z.strictObject({ status: z.enum(["published", "archived"]), revision });
const catalogFilters = z.strictObject({
  q: z.string().trim().max(120).optional(), sector: sector.optional(), location: z.string().trim().max(160).optional(),
  employmentType: employmentType.optional(), availability: z.enum(["open", "closed", "all"]).optional(), cursor,
});
const managementFilters = catalogFilters.extend({ status: z.enum(["draft", "published", "archived"]).optional() });

export function jobInformationRouter(isReady: () => boolean, auth?: AuthOptions) {
  const router = express.Router();
  const browser = auth && createBrowserAuth(auth.origin, auth.accessKey);
  const catalog = "/job-information";
  const mine = "/me/job-information";
  const admin = "/admin/job-information";
  const paths = [catalog, mine, admin];
  router.use(paths, (_request, response, next) => {
    response.setHeader("Cache-Control", "private, no-store");
    if (!isReady()) throw new HttpError(503, "JOB_INFORMATION_UNAVAILABLE", "Job information is temporarily unavailable.");
    next();
  });
  router.get(catalog, async (request, response) =>
    response.json({ data: await jobVacancies(false, validate(catalogFilters, request.query)), meta: {} }));
  router.get(`${catalog}/:id`, async (request, response) =>
    response.json({ data: await jobVacancy(validate(vacancyId, request.params.id)), meta: {} }));
  if (!browser) return router;
  const { requireCsrf, signedInUser } = browser;
  router.use(paths, requireCsrf, express.json({ limit: "36kb" }));

  async function member(request: Request) {
    return (await signedInUser(request))._id;
  }
  router.use(admin, async (request, response, next) => {
    const user = await signedInUser(request);
    requireRoles(user, "admin", "super_admin");
    response.locals.actorId = user._id;
    next();
  });
  router.post(`${catalog}/requests`, async (request, response) => {
    const userId = await member(request);
    const { listingId } = validate(z.strictObject({ listingId: vacancyId }), request.body);
    await limit("save-job-vacancy", userId, 30, 60_000);
    response.status(201).json({ data: await saveVacancy(userId, listingId), meta: {} });
  });
  router.get(mine, async (request, response) => {
    const query = validate(z.strictObject({ cursor }), request.query);
    response.json({ data: await savedVacancies(await member(request), query.cursor), meta: {} });
  });
  router.get(`${mine}/:id`, async (request, response) =>
    response.json({ data: await savedVacancy(await member(request), validate(vacancyId, request.params.id)), meta: {} }));
  router.delete(`${mine}/:id`, async (request, response) => {
    await removeSavedVacancy(await member(request), validate(vacancyId, request.params.id));
    response.status(204).end();
  });

  router.get(`${admin}/listings`, async (request, response) =>
    response.json({ data: await jobVacancies(true, validate(managementFilters, request.query)), meta: {} }));
  router.post(`${admin}/listings`, async (request, response) =>
    response.status(201).json({ data: await createVacancy(validate(vacancy, request.body), response.locals.actorId), meta: {} }));
  router.get(`${admin}/listings/:id`, async (request, response) =>
    response.json({ data: await jobVacancy(validate(vacancyId, request.params.id), true), meta: {} }));
  router.put(`${admin}/listings/:id`, async (request, response) => {
    const { revision: expected, ...input } = validate(vacancyEdit, request.body);
    response.json({ data: await editVacancy(validate(vacancyId, request.params.id), expected, input, response.locals.actorId), meta: {} });
  });
  router.patch(`${admin}/listings/:id`, async (request, response) => {
    const { revision: expected, status } = validate(publication, request.body);
    response.json({ data: await changeVacancyPublication(validate(vacancyId, request.params.id), expected, status, response.locals.actorId), meta: {} });
  });
  return router;
}
