import express from "express";
import { z } from "zod";
import { membershipCategories, type PaymentMode, type ReportDays } from "@tig/contracts";
import { HttpError } from "../../http-error.js";
import { createBrowserAuth } from "../auth/browser-auth.js";
import { requireRoles } from "../auth/roles.js";
import type { AuthOptions } from "../auth/router.js";
import { email, validate } from "../auth/validation.js";
import type { ExamDefinition } from "../membership-exams/bank.js";
import { intakeSettings, setExamIntake } from "../membership-exams/intake.js";
import { adminAccounts, adminReport } from "./admin.js";
import { memberDashboard } from "./member.js";
import { memberOnboarding } from "./onboarding.js";
import { operationsCsv, operationsReport } from "./operations.js";

const reportsQuery = z.object({
  mode: z.enum(["test", "live"]).optional(),
  days: z.enum(["7", "30", "90"]).optional(),
}).strict();
const accountsQuery = z.object({
  email: email.optional(),
  status: z.enum(["active", "pending"]).optional(),
  after: z.string().regex(/^[0-9a-f]{24}$/).optional(),
}).strict();
const intakeForm = z.strictObject({ accepting: z.boolean() });
const operationsQuery = z.strictObject({
  mode: z.enum(["test", "live"]).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
});
const operationsExportQuery = operationsQuery.extend({ view: z.enum(["daily", "services"]) });

export function dashboardsRouter(
  isReady: () => boolean, auth: AuthOptions | undefined, definitions: ExamDefinition[], checkoutMode: PaymentMode | null,
) {
  const router = express.Router();
  const superAdminReports = "/admin/super-admin/reports";
  const superAdminIntake = "/admin/super-admin/exam-intake";
  const operations = "/admin/super-admin/operations";
  router.use(["/me/onboarding", "/me/dashboard", "/admin/reports", "/admin/users", superAdminReports, superAdminIntake, operations], (_request, response, next) => {
    response.setHeader("Cache-Control", "private, no-store");
    if (!auth || !isReady()) throw new HttpError(503, "DASHBOARD_UNAVAILABLE", "The dashboard is temporarily unavailable.");
    next();
  });
  if (!auth) return router;
  const { signedInUser, requireCsrf } = createBrowserAuth(auth.origin, auth.accessKey);
  const onboardingMode = checkoutMode ?? "live";

  router.get("/me/onboarding", async (request, response) => {
    response.json({ data: await memberOnboarding(await signedInUser(request), onboardingMode), meta: {} });
  });

  router.get("/me/dashboard", async (request, response) => {
    const user = await signedInUser(request);
    if ((await memberOnboarding(user, onboardingMode)).step !== "dashboard") {
      throw new HttpError(403, "ONBOARDING_REQUIRED", "Complete your membership exam, payment and resume to open the dashboard.");
    }
    response.json({ data: await memberDashboard(user, definitions, checkoutMode), meta: {} });
  });

  async function sendReport(request: express.Request, response: express.Response) {
    const { mode, days } = validate(reportsQuery, request.query);
    const data = await adminReport(mode ?? checkoutMode ?? "test", Number(days ?? "30") as ReportDays, definitions);
    response.json({ data, meta: {} });
  }

  router.get("/admin/reports", async (request, response) => {
    requireRoles(await signedInUser(request), "admin", "super_admin");
    await sendReport(request, response);
  });

  router.get(superAdminReports, async (request, response) => {
    requireRoles(await signedInUser(request), "super_admin");
    await sendReport(request, response);
  });

  router.get(operations, async (request, response) => {
    requireRoles(await signedInUser(request), "super_admin");
    const { mode, from, to } = validate(operationsQuery, request.query);
    response.json({ data: await operationsReport(mode ?? checkoutMode ?? "test", from, to), meta: {} });
  });

  router.get(`${operations}/export`, async (request, response) => {
    requireRoles(await signedInUser(request), "super_admin");
    const { mode, from, to, view } = validate(operationsExportQuery, request.query);
    const report = await operationsReport(mode ?? checkoutMode ?? "test", from, to);
    response.attachment(`checkout-${view}-${report.mode}-${report.current.from}-${report.current.to}.csv`)
      .type("text/csv").send(operationsCsv(report, view));
  });

  router.get(superAdminIntake, async (request, response) => {
    requireRoles(await signedInUser(request), "super_admin");
    response.json({ data: await intakeSettings(), meta: {} });
  });

  router.put(`${superAdminIntake}/:category`, requireCsrf, express.json({ limit: "2kb" }), async (request, response) => {
    const user = await signedInUser(request);
    requireRoles(user, "super_admin");
    const category = validate(z.enum(membershipCategories), request.params.category);
    const { accepting } = validate(intakeForm, request.body);
    await setExamIntake(category, accepting, user._id);
    response.json({ data: await intakeSettings(), meta: {} });
  });

  router.get("/admin/users", async (request, response) => {
    requireRoles(await signedInUser(request), "admin", "super_admin");
    response.json({ data: await adminAccounts(validate(accountsQuery, request.query)), meta: {} });
  });

  return router;
}
