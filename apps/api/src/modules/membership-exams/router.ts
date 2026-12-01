import express, { type Request } from "express";
import { z } from "zod";
import { HttpError } from "../../http-error.js";
import { createBrowserAuth } from "../auth/browser-auth.js";
import { requireRoles } from "../auth/roles.js";
import type { AuthOptions } from "../auth/router.js";
import { validate } from "../auth/validation.js";
import { itemId, questionCount, type ExamDefinition } from "./bank.js";
import { membershipPlans } from "./pricing.js";
import { finalizeAttempt, listExams, readAttempt, readResult, saveAnswers, startExam } from "./service.js";

const attemptId = z.string().regex(/^[a-f0-9]{24}$/);
const revision = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const submitForm = z.object({ revision }).strict();
const saveForm = z.object({
  revision, answers: z.array(z.object({ questionId: itemId, optionId: itemId }).strict()).max(questionCount),
}).strict();

export function examRouter(definitions: ExamDefinition[], isReady: () => boolean, auth?: AuthOptions) {
  const router = express.Router();
  router.get("/plans", (_request, response) => {
    response.json({ data: membershipPlans(), meta: {} });
  });

  router.use(["/exams", "/attempts"], (_request, response, next) => {
    response.setHeader("Cache-Control", "no-store");
    if (!auth || !isReady()) {
      throw new HttpError(503, "EXAM_UNAVAILABLE", "Membership exams are currently unavailable.");
    }
    next();
  });
  if (!auth) return router;

  const { requireCsrf, signedInUser } = createBrowserAuth(auth.origin, auth.accessKey);
  router.use(["/exams", "/attempts"], requireCsrf, express.json({ limit: "12kb" }));

  async function studentId(request: Request) {
    const user = await signedInUser(request);
    requireRoles(user, "student");
    return user._id;
  }

  router.get("/exams", async (request, response) => {
    const data = await listExams(await studentId(request), definitions);
    response.json({ data, meta: {} });
  });

  router.post("/exams/:id/attempts", async (request, response) => {
    const data = await startExam(await studentId(request), request.params.id, definitions);
    response.json({ data, meta: {} });
  });

  router.get("/attempts/:id", async (request, response) => {
    const data = await readAttempt(await studentId(request), validate(attemptId, request.params.id));
    response.json({ data, meta: {} });
  });

  router.patch("/attempts/:id/answers", async (request, response) => {
    const userId = await studentId(request);
    const id = validate(attemptId, request.params.id);
    const { revision, answers } = validate(saveForm, request.body);
    response.json({ data: await saveAnswers(userId, id, revision, answers), meta: {} });
  });

  router.post("/attempts/:id/submit", async (request, response) => {
    const userId = await studentId(request);
    const id = validate(attemptId, request.params.id);
    const { revision } = validate(submitForm, request.body);
    response.json({ data: await finalizeAttempt(userId, id, revision), meta: {} });
  });

  router.get("/attempts/:id/result", async (request, response) => {
    const data = await readResult(await studentId(request), validate(attemptId, request.params.id));
    response.json({ data, meta: {} });
  });

  return router;
}
