import { randomUUID } from "node:crypto";
import express, { type ErrorRequestHandler, type Response } from "express";
import helmet from "helmet";
import type { ApiError, ApiSuccess, Liveness, Readiness } from "@tig/contracts";
import { HttpError } from "./http-error.js";
import { authRouter, type AuthOptions } from "./modules/auth/router.js";
import type { ExamDefinition } from "./modules/membership-exams/bank.js";
import { examRouter } from "./modules/membership-exams/router.js";
import type { CheckoutOptions } from "./modules/checkout/razorpay.js";
import { checkoutRouter } from "./modules/checkout/router.js";
import { resumeRouter } from "./modules/resumes/router.js";
import { dashboardsRouter } from "./modules/dashboards/router.js";
import { learningRouter } from "./modules/learning/router.js";
import { counsellingRouter } from "./modules/counselling/router.js";
import { internshipsRouter } from "./modules/internships/router.js";
import { jobApplicationsRouter } from "./modules/job-applications/router.js";
import { jobInformationRouter } from "./modules/job-information/router.js";
import { studyAbroadRouter } from "./modules/study-abroad/router.js";
import { educationVisaRouter } from "./modules/education-visa/router.js";
import { teachingRouter } from "./modules/teaching/router.js";
import { notificationsRouter } from "./modules/notifications/router.js";
import { supportRouter } from "./modules/support/router.js";
import { contentRouter } from "./modules/content/router.js";
import { servicesRouter } from "./modules/services/router.js";
import { studentRegistrationsRouter } from "./modules/student-registrations/router.js";
import type { VisaDocumentStore } from "./modules/education-visa/storage.js";

type DatabaseStatus = Readiness["database"] | "unavailable";

function sendError(
  response: Response<ApiError>,
  status: number,
  code: string,
  message: string,
) {
  response.status(status).json({
    error: { code, message, requestId: response.locals.requestId },
  });
}

export function createApp(databaseStatus: () => DatabaseStatus, auth?: AuthOptions, exams: ExamDefinition[] = [],
  checkout?: CheckoutOptions, visaDocuments?: VisaDocumentStore, webOrigin = auth?.origin ?? "http://localhost:3000") {
  const app = express();
  app.disable("x-powered-by");
  if (auth?.trustProxyHops) app.set("trust proxy", auth.trustProxyHops);
  app.use(helmet());
  app.use((_request, response, next) => {
    const requestId = randomUUID();
    response.locals.requestId = requestId;
    response.setHeader("X-Request-Id", requestId);
    next();
  });

  app.get("/api/v1/health/live", (_request, response: Response<ApiSuccess<Liveness>>) => {
    response.setHeader("Cache-Control", "no-store");
    response.json({ data: { status: "live" }, meta: {} });
  });

  app.get(
    "/api/v1/health/ready",
    (_request, response: Response<ApiSuccess<Readiness> | ApiError>) => {
      response.setHeader("Cache-Control", "no-store");

      const database = databaseStatus();
      if (database === "unavailable") {
        sendError(response, 503, "SERVICE_UNAVAILABLE", "The database is unavailable.");
        return;
      }

      response.json({ data: { status: "ready", database }, meta: {} });
    },
  );

  app.use("/api/v1", learningRouter(() => databaseStatus() === "connected", auth, checkout?.mode));
  app.use("/api/v1", counsellingRouter(() => databaseStatus() === "connected", auth, checkout));
  app.use("/api/v1", internshipsRouter(() => databaseStatus() === "connected", auth, checkout));
  app.use("/api/v1", jobApplicationsRouter(() => databaseStatus() === "connected", auth, checkout));
  app.use("/api/v1", jobInformationRouter(() => databaseStatus() === "connected", auth));
  app.use("/api/v1", studyAbroadRouter(() => databaseStatus() === "connected", auth, checkout));
  app.use("/api/v1", studyAbroadRouter(() => databaseStatus() === "connected", auth, checkout, "study-in-india"));
  app.use("/api/v1", educationVisaRouter(() => databaseStatus() === "connected", auth, checkout, visaDocuments));
  app.use("/api/v1", authRouter(auth, () => databaseStatus() === "connected"));
  app.use("/api/v1", examRouter(exams, () => databaseStatus() === "connected", auth));
  app.use("/api/v1", checkoutRouter(() => databaseStatus() === "connected", auth, checkout, Boolean(visaDocuments)));
  app.use("/api/v1", resumeRouter(() => databaseStatus() === "connected", auth, checkout?.mode));
  app.use("/api/v1", dashboardsRouter(() => databaseStatus() === "connected", auth, exams, checkout?.mode ?? null));
  app.use("/api/v1", teachingRouter(() => databaseStatus() === "connected", auth));
  app.use("/api/v1", supportRouter(() => databaseStatus() === "connected", auth));
  app.use("/api/v1", notificationsRouter(() => databaseStatus() === "connected", auth));
  app.use("/api/v1", contentRouter(() => databaseStatus() === "connected", auth));
  app.use("/api/v1", servicesRouter(() => databaseStatus() === "connected", auth, checkout));
  app.use("/api/v1", studentRegistrationsRouter(() => databaseStatus() === "connected", webOrigin, auth));

  app.use((_request, response) => {
    sendError(response, 404, "NOT_FOUND", "Route not found.");
  });

  const errors: ErrorRequestHandler = (error: unknown, _request, response, next) => {
    if (response.headersSent) return next(error);
    if (error instanceof HttpError) {
      if (error.retryAfter !== undefined) response.setHeader("Retry-After", error.retryAfter);
      sendError(response, error.status, error.code, error.message);
      return;
    }
    if (error && typeof error === "object" && "type" in error) {
      if (error.type === "entity.parse.failed") return sendError(response, 400, "INVALID_JSON", "Invalid JSON.");
      if (error.type === "entity.too.large") return sendError(response, 413, "BODY_TOO_LARGE", "The request body is too large.");
    }
    console.error("Unhandled API error", response.locals.requestId);
    sendError(response, 500, "INTERNAL_ERROR", "Something went wrong. Try again.");
  };
  app.use(errors);

  return app;
}
