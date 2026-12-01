import express, { type Request } from "express";
import { visaDocumentTypes, visaMaxDocumentBytes } from "@tig/contracts";
import { z } from "zod";
import { HttpError } from "../../http-error.js";
import { createBrowserAuth } from "../auth/browser-auth.js";
import { limit } from "../auth/rate-limit.js";
import { requireRoles } from "../auth/roles.js";
import type { AuthOptions } from "../auth/router.js";
import { validate } from "../auth/validation.js";
import type { CheckoutOptions } from "../checkout/razorpay.js";
import { cancelVisaCase, publishVisaOffering, quoteVisaCase, saveVisaOffering, startVisaCase,
  updateVisaStatus, visaCase, visaCases, visaOffering, visaOfferings } from "./cases.js";
import { requireVisaDownload, requireVisaUpload, reviewVisaDocument, uploadVisaDocument, visaDocument } from "./documents.js";
import type { VisaDocumentStore } from "./storage.js";

const id = z.string().regex(/^[a-f0-9]{24}$/);
const text = (max: number) => z.string().trim().min(1).max(max);
const offeringForm = z.strictObject({
  country: text(100), title: text(160), description: text(2500),
  checklist: z.array(z.strictObject({ label: text(160), required: z.boolean() })).min(1).max(16)
    .refine((items) => new Set(items.map(({ label }) => label.normalize("NFKC").toLowerCase())).size === items.length, "Use distinct checklist labels."),
});
const publication = z.strictObject({ status: z.enum(["published", "archived"]) });
const quoteForm = z.strictObject({ amountPaise: z.number().int().min(100).max(100000000), expiresAt: z.iso.datetime({ offset: true }), note: text(1000).optional() });
const review = z.strictObject({
  status: z.enum(["accepted", "changes_requested"]), version: z.string().regex(/^[0-9a-f]{64}$/), note: text(1000).optional(),
})
  .refine(({ status, note }) => status !== "changes_requested" || Boolean(note), "Explain what needs to change.");
const advance = z.strictObject({ status: z.enum(["submitted", "decided"]), note: text(1000).optional() })
  .refine(({ status, note }) => status !== "decided" || Boolean(note), "Record the visa decision.");
const media = z.enum(visaDocumentTypes);
const extensions = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png" } as const;

export function educationVisaRouter(isReady: () => boolean, auth?: AuthOptions, checkout?: CheckoutOptions, store?: VisaDocumentStore) {
  const router = express.Router();
  const browser = auth && createBrowserAuth(auth.origin, auth.accessKey);
  const mode = checkout?.mode ?? "live";
  const catalog = "/education-visa";
  const mine = "/me/education-visa";
  const admin = "/admin/education-visa";
  const docs = "/documents";
  const paths = [catalog, mine, admin, docs];
  router.use(paths, (_request, response, next) => {
    response.setHeader("Cache-Control", "private, no-store");
    if (!isReady()) throw new HttpError(503, "VISA_UNAVAILABLE", "Education visa services are unavailable.");
    next();
  });
  router.get(catalog, async (_request, response) => response.json({ data: await visaOfferings(), meta: {} }));
  router.get(`${catalog}/:id`, async (request, response) => response.json({ data: await visaOffering(validate(id, request.params.id)), meta: {} }));
  if (!browser) return router;
  const { requireCsrf, signedInUser } = browser;
  router.use(paths, requireCsrf, express.json({ limit: "24kb" }));

  async function student(request: Request) {
    const user = await signedInUser(request);
    requireRoles(user, "student");
    return user._id;
  }
  function documentStore() {
    if (!store) throw new HttpError(503, "VISA_STORAGE_UNAVAILABLE", "Secure document storage is unavailable.");
    return store;
  }
  async function downloadable(request: Request, itemId: string) {
    const user = await signedInUser(request);
    requireRoles(user, "student", "admin", "super_admin");
    const staff = user.roles.includes("admin") || user.roles.includes("super_admin");
    const item = await visaDocument(itemId, user._id, mode).catch((cause: unknown) => {
      if (staff && cause instanceof HttpError && cause.status === 404) return visaDocument(itemId, null, mode);
      throw cause;
    });
    return { userId: user._id, ...requireVisaDownload(item) };
  }
  router.use(admin, async (request, response, next) => {
    const user = await signedInUser(request);
    requireRoles(user, "admin", "super_admin");
    response.locals.actor = user._id;
    next();
  });
  router.post(`${catalog}/requests`, async (request, response) => {
    const user = await student(request);
    const { offeringId } = validate(z.strictObject({ offeringId: id }), request.body);
    await limit("education-visa-request", user, 15, 60_000);
    response.status(201).json({ data: await startVisaCase(user, offeringId, mode), meta: {} });
  });
  router.get(mine, async (request, response) => response.json({ data: await visaCases(await student(request), mode), meta: {} }));
  router.get(`${mine}/:id`, async (request, response) =>
    response.json({ data: await visaCase(await student(request), mode, validate(id, request.params.id)), meta: {} }));
  router.post(`${mine}/:id/cancel`, async (request, response) =>
    response.json({ data: await cancelVisaCase(await student(request), validate(id, request.params.id), mode), meta: {} }));

  router.get(`${admin}/offerings`, async (_request, response) => response.json({ data: await visaOfferings(true), meta: {} }));
  router.post(`${admin}/offerings`, async (request, response) =>
    response.status(201).json({ data: await saveVisaOffering(validate(offeringForm, request.body)), meta: {} }));
  router.get(`${admin}/offerings/:id`, async (request, response) =>
    response.json({ data: await visaOffering(validate(id, request.params.id), true), meta: {} }));
  router.put(`${admin}/offerings/:id`, async (request, response) =>
    response.json({ data: await saveVisaOffering(validate(offeringForm, request.body), validate(id, request.params.id)), meta: {} }));
  router.patch(`${admin}/offerings/:id`, async (request, response) => {
    const { status } = validate(publication, request.body);
    response.json({ data: await publishVisaOffering(validate(id, request.params.id), status), meta: {} });
  });
  router.get(`${admin}/cases`, async (_request, response) => response.json({ data: await visaCases(null, mode), meta: {} }));
  router.get(`${admin}/cases/:id`, async (request, response) =>
    response.json({ data: await visaCase(null, mode, validate(id, request.params.id)), meta: {} }));
  router.post(`${admin}/cases/:id/quotes`, async (request, response) => response.status(201).json({
    data: await quoteVisaCase(validate(id, request.params.id), mode, response.locals.actor, validate(quoteForm, request.body)), meta: {},
  }));
  router.patch(`${admin}/cases/:id/checklist/:itemId`, async (request, response) => {
    const input = validate(review, request.body);
    response.json({ data: await reviewVisaDocument(validate(id, request.params.id), validate(id, request.params.itemId), mode, input), meta: {} });
  });
  router.patch(`${admin}/cases/:id/status`, async (request, response) => {
    const { status, note } = validate(advance, request.body);
    response.json({ data: await updateVisaStatus(validate(id, request.params.id), mode, response.locals.actor, status, note), meta: {} });
  });

  router.post(`${docs}/upload-intents`, async (request, response) => {
    const user = await student(request);
    const { itemId } = validate(z.strictObject({ itemId: id }), request.body);
    const item = await visaDocument(itemId, user, mode);
    requireVisaUpload(item, mode);
    await limit("visa-upload-intent", user, 30, 60_000);
    response.json({ data: documentStore().permit("upload", user, itemId, item.storageKey ?? ""), meta: {} });
  });
  router.post(`${docs}/:id/upload`, async (request, response, next) => {
    const user = await student(request);
    const itemId = validate(id, request.params.id);
    const item = await visaDocument(itemId, user, mode);
    requireVisaUpload(item, mode);
    documentStore().verify(request.query.permit, "upload", user, itemId, item.storageKey ?? "");
    await limit("visa-private-upload", user, 20, 60_000);
    const type = media.safeParse(request.get("Content-Type"));
    if (!type.success) throw new HttpError(415, "VISA_DOCUMENT_TYPE", "Upload a PDF, PNG, or JPEG file.");
    response.locals.upload = { user, itemId, type: type.data };
    next();
  }, express.raw({ type: [...visaDocumentTypes], limit: visaMaxDocumentBytes, inflate: false }), async (request, response) => {
    const { user, itemId, type } = response.locals.upload;
    if (!Buffer.isBuffer(request.body)) throw new HttpError(400, "VISA_DOCUMENT_EMPTY", "Choose a document to upload.");
    response.status(201).json({ data: await uploadVisaDocument(itemId, user, mode, request.query.permit, type, request.body, documentStore()), meta: {} });
  });
  router.post(`${docs}/:id/download-intents`, async (request, response) => {
    const itemId = validate(id, request.params.id);
    const item = await downloadable(request, itemId);
    await limit("visa-download-intent", item.userId, 50, 60_000);
    response.json({ data: documentStore().permit("download", item.userId, itemId, item.key), meta: {} });
  });
  router.get(`${docs}/:id/download`, async (request, response) => {
    const itemId = validate(id, request.params.id);
    const item = await downloadable(request, itemId);
    const documents = documentStore();
    documents.verify(request.query.permit, "download", item.userId, itemId, item.key);
    await limit("visa-private-download", item.userId, 50, 60_000);
    response.attachment(`visa-document.${extensions[item.type]}`).type(item.type).send(await documents.read(item.key));
  });
  return router;
}
