import express from "express";
import { supportCategories, supportPriorities, supportStatuses } from "@tig/contracts";
import { z } from "zod";
import { HttpError } from "../../http-error.js";
import { createBrowserAuth } from "../auth/browser-auth.js";
import { limit } from "../auth/rate-limit.js";
import { requireRoles } from "../auth/roles.js";
import type { AuthOptions } from "../auth/router.js";
import { email, validate } from "../auth/validation.js";
import { createTicket, listTickets, readTicket, supportQueue, updateTicket } from "./service.js";

const id = z.string().regex(/^[0-9a-f]{24}$/);
const message = z.string().trim().min(1).max(3000).refine((value) => !value.includes("\u0000"));
const ticketQuery = z.strictObject({ after: id.optional(), status: z.enum(supportStatuses).optional() });
const historyQuery = z.strictObject({
  before: z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().positive()).optional(),
});
const newTicket = z.strictObject({
  subject: message.min(4).max(120),
  category: z.enum(supportCategories),
  body: message,
  requestKey: z.uuid(),
});
const action = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("reply"), body: message }),
  z.strictObject({ action: z.literal("note"), body: message }),
  z.strictObject({ action: z.literal("resolve") }),
  z.strictObject({ action: z.literal("reopen") }),
  z.strictObject({ action: z.literal("assign"), email: email.nullable(), priority: z.enum(supportPriorities) }),
]);

export function supportRouter(isReady: () => boolean, auth?: AuthOptions) {
  const router = express.Router();
  const mine = "/support/tickets";
  const queue = "/admin/support/tickets";
  router.use([mine, queue], (_request, response, next) => {
    response.setHeader("Cache-Control", "private, no-store");
    if (!auth || !isReady()) throw new HttpError(503, "SUPPORT_UNAVAILABLE", "Support is temporarily unavailable.");
    next();
  });
  if (!auth) return router;
  const { signedInUser, requireCsrf } = createBrowserAuth(auth.origin, auth.accessKey);
  const json = express.json({ limit: "20kb" });

  async function viewer(request: express.Request, staff: boolean) {
    const user = await signedInUser(request);
    if (staff) requireRoles(user, "admin", "super_admin", "support");
    return { userId: user._id, staff };
  }

  for (const [path, staff] of [[mine, false], [queue, true]] as const) {
    router.get(path, async (request, response) => {
      const current = await viewer(request, staff);
      const query = validate(ticketQuery, request.query);
      response.json({ data: await (staff ? supportQueue(current, query) : listTickets(current, query)), meta: {} });
    });
    router.get(`${path}/:id`, async (request, response) => {
      const current = await viewer(request, staff);
      const { before } = validate(historyQuery, request.query);
      response.json({ data: await readTicket(current, validate(id, request.params.id), before), meta: {} });
    });
    router.post(`${path}/:id/actions`, requireCsrf, json, async (request, response) => {
      const current = await viewer(request, staff);
      const ticketId = validate(id, request.params.id);
      const input = validate(action, request.body);
      await limit("support-action", current.userId, 60, 60 * 1000);
      await updateTicket(current, ticketId, input);
      response.status(204).end();
    });
  }

  router.post(mine, requireCsrf, json, async (request, response) => {
    const { userId } = await viewer(request, false);
    const input = validate(newTicket, request.body);
    await limit("support-create", userId, 10, 60 * 60 * 1000);
    response.json({ data: await createTicket(userId, input), meta: {} });
  });
  return router;
}
