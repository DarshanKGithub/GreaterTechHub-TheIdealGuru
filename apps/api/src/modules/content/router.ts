import express from "express";
import { z } from "zod";
import { HttpError } from "../../http-error.js";
import { createBrowserAuth } from "../auth/browser-auth.js";
import type { AuthOptions } from "../auth/router.js";
import { requireRoles } from "../auth/roles.js";
import { validate } from "../auth/validation.js";
import { changeAnnouncement, createAnnouncement, listAnnouncements, publicAnnouncements } from "./service.js";

const id = z.string().regex(/^[a-f0-9]{24}$/);
const draft = z.strictObject({
  title: z.string().trim().min(1).max(120).refine((value) => !/[\r\n\u0000]/u.test(value), "Enter a single-line title."),
  body: z.string().trim().min(1).max(1000).refine((value) => !value.includes("\u0000"), "Enter plain text."),
});
const revision = z.number().int().nonnegative().max(2_147_483_646);
const change = z.discriminatedUnion("action", [
  draft.extend({ action: z.literal("save"), revision }),
  z.strictObject({ action: z.enum(["publish", "unpublish"]), revision }),
]);

export function contentRouter(isReady: () => boolean, auth?: AuthOptions) {
  const router = express.Router();
  const publicPath = "/content/homepage-announcements";
  const admin = "/admin/super-admin/content/announcements";
  router.use([publicPath, admin], (_request, response, next) => {
    response.setHeader("Cache-Control", "private, no-store");
    if (!isReady()) throw new HttpError(503, "CONTENT_UNAVAILABLE", "Content is temporarily unavailable.");
    next();
  });
  router.get(publicPath, async (_request, response) => {
    response.json({ data: await publicAnnouncements(), meta: {} });
  });
  if (!auth) return router;

  const { signedInUser, requireCsrf } = createBrowserAuth(auth.origin, auth.accessKey);
  router.use(admin, requireCsrf, async (request, response, next) => {
    const user = await signedInUser(request);
    requireRoles(user, "super_admin");
    response.locals.actor = user._id;
    next();
  }, express.json({ limit: "8kb" }));
  router.get(admin, async (_request, response) => {
    response.json({ data: await listAnnouncements(), meta: {} });
  });
  router.post(admin, async (request, response) => {
    response.status(201).json({ data: await createAnnouncement(response.locals.actor, validate(draft, request.body)), meta: {} });
  });
  router.patch(`${admin}/:id`, async (request, response) => {
    const { revision: version, ...action } = validate(change, request.body);
    response.json({ data: await changeAnnouncement(validate(id, request.params.id), response.locals.actor, version, action), meta: {} });
  });
  return router;
}
