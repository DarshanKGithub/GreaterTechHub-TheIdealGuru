import express from "express";
import { z } from "zod";
import { HttpError } from "../../http-error.js";
import { createBrowserAuth } from "../auth/browser-auth.js";
import type { AuthOptions } from "../auth/router.js";
import { validate } from "../auth/validation.js";
import { getNotificationPreferences, listNotifications, markAllNotificationsRead, markNotificationRead,
  setNotificationPreferences } from "./service.js";

const id = z.string().regex(/^[0-9a-f]{24}$/);
const query = z.strictObject({ after: id.optional() });
const preferences = z.strictObject({ support: z.boolean(), membership: z.boolean() });

export function notificationsRouter(isReady: () => boolean, auth?: AuthOptions) {
  const router = express.Router();
  const path = "/me/notifications";
  router.use(path, (_request, response, next) => {
    response.setHeader("Cache-Control", "private, no-store");
    if (!auth || !isReady()) throw new HttpError(503, "NOTIFICATIONS_UNAVAILABLE", "Notifications are temporarily unavailable.");
    next();
  });
  if (!auth) return router;
  const { signedInUser, requireCsrf } = createBrowserAuth(auth.origin, auth.accessKey);

  router.get(path, async (request, response) => {
    const user = await signedInUser(request);
    const { after } = validate(query, request.query);
    response.json({ data: await listNotifications(user._id, after), meta: {} });
  });
  router.get(`${path}/preferences`, async (request, response) => {
    const user = await signedInUser(request);
    response.json({ data: await getNotificationPreferences(user._id), meta: {} });
  });
  router.put(`${path}/preferences`, requireCsrf, express.json({ limit: "2kb" }), async (request, response) => {
    const user = await signedInUser(request);
    response.json({ data: await setNotificationPreferences(user._id, validate(preferences, request.body)), meta: {} });
  });
  router.post(`${path}/read-all`, requireCsrf, async (request, response) => {
    await markAllNotificationsRead((await signedInUser(request))._id);
    response.status(204).end();
  });
  router.post(`${path}/:id/read`, requireCsrf, async (request, response) => {
    await markNotificationRead((await signedInUser(request))._id, validate(id, request.params.id));
    response.status(204).end();
  });
  return router;
}
