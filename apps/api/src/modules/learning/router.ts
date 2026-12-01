import { coachingCategoryLabels, isAcademicProgram, isLanguageModule, languageCourseOptions, learningModuleLabels, minimumCoursePaymentPaise, talentAcademicCategories, talentHuntTiers,
  type CoachingCategory, type LanguageCourseOption, type LearningModule, type PaymentMode, type Role, type TalentAcademicCategory, type TalentHuntTier } from "@tig/contracts";
import express, { type Request } from "express";
import { z } from "zod";
import { HttpError } from "../../http-error.js";
import { createBrowserAuth } from "../auth/browser-auth.js";
import { limit } from "../auth/rate-limit.js";
import { requireRoles } from "../auth/roles.js";
import type { AuthOptions } from "../auth/router.js";
import { validate } from "../auth/validation.js";
import { adminAssessments, changeAssessment, createAssessment } from "./assessment-admin.js";
import { courseAssessments, readAssessmentAttempt, startAssessment, updateAssessmentAttempt } from "./assessment-attempts.js";
import { assessmentAnswers, assessmentDraft, editAssessment, publishAssessment } from "./assessment-validation.js";
import { renderCertificatePdf } from "./certificate-pdf.js";
import { ownedCertificate, verifyCertificate } from "./certificates.js";
import {
  cancelRequest, catalog, changePublication, completeLesson, completeSpeakingPractice, courseLessons, courses,
  createCourse, enrollments, publishedCourse, readEnrollment, requestEnrollment,
} from "./service.js";
import { talentRankings } from "./talent-hunt.js";
import { programInternships, readProgramProgress, reviewInternship, updateInternship } from "./program-internships.js";

const modules = Object.keys(learningModuleLabels) as LearningModule[];
const id = z.string().regex(/^[a-f0-9]{24}$/, "Invalid learning record ID.");
const certificateCode = z.string().trim().toLowerCase().regex(/^[a-f0-9]{32}$/, "Enter a 32-character certificate code.");
const requestForm = z.strictObject({ courseId: id });
const grade = z.number().int().min(1).max(12);
const talentRegistration = { courseId: id, location: z.string().trim().min(1).max(100).optional() };
const talentEntry = z.union([
  z.strictObject({ ...talentRegistration, category: z.enum(Object.keys(talentAcademicCategories) as TalentAcademicCategory[]) }),
  z.strictObject({ ...talentRegistration, grade }),
]);
const hunt = z.strictObject({
  tier: z.enum(Object.keys(talentHuntTiers) as TalentHuntTier[]),
  location: z.string().trim().min(1).max(100).nullable(),
  opensAt: z.iso.datetime({ offset: true }), closesAt: z.iso.datetime({ offset: true }),
}).refine(({ opensAt, closesAt }) => Date.parse(opensAt) < Date.parse(closesAt), "The exam must close after it opens.")
  .refine(({ tier, location }) => (tier === "national") === (location === null), "Specify the eligible school, district, or state.");
const publication = z.strictObject({ status: z.enum(["published", "archived"]) });
const lesson = z.strictObject({ title: z.string().trim().min(1).max(140), content: z.string().trim().min(1).max(6000) });
const languageLesson = z.discriminatedUnion("skill", [
  z.strictObject({ skill: z.literal("grammar") }),
  z.strictObject({ skill: z.literal("vocabulary") }),
  z.strictObject({
    skill: z.literal("speaking"),
    prompt: z.string().trim().min(1).max(1000),
    modelPhrase: z.string().trim().min(1).max(500),
  }),
]);
const timestamp = z.iso.datetime({ offset: true });
const coachingCategory = z.enum(Object.keys(coachingCategoryLabels) as CoachingCategory[]);
const program = z.strictObject({
  startsOn: z.iso.date(), endsOn: z.iso.date().optional(),
  examOpensAt: timestamp, examClosesAt: timestamp, resultsAt: timestamp.optional(),
  internshipStartsOn: z.iso.date(), previousSessionId: id.optional(),
  subjects: z.array(z.strictObject({
    title: z.string().trim().min(1).max(120), lectures: z.array(lesson).length(8),
  })).length(4).refine((subjects) => new Set(subjects.map(({ title }) => title.toLowerCase())).size === 4, "Use four distinct subject names."),
});
const draft = z.strictObject({
  module: z.enum(modules),
  title: z.string().trim().min(1).max(140),
  description: z.string().trim().min(1).max(3000),
  pricePaise: z.union([z.literal(0), z.number().int().min(minimumCoursePaymentPaise).max(100_000_000), z.null()],
    "Enter a course price of at least ₹1, 0 for free enrollment, or leave it blank."),
  lessons: z.array(lesson.extend({ language: languageLesson.optional() })).max(60),
  talentHunt: hunt.optional(),
  program: program.optional(),
  languageOption: z.enum(Object.keys(languageCourseOptions) as LanguageCourseOption[]).optional(),
  coachingCategory: coachingCategory.optional(),
}).refine(({ module, coachingCategory }) => (module === "competitive-coaching") === !!coachingCategory,
"Choose an exam category for Competitive Coaching courses.")
.refine(({ module, lessons, talentHunt, program, languageOption }) =>
  !isLanguageModule(module) || (!!languageOption && languageCourseOptions[languageOption].module === module && !talentHunt && !program &&
      lessons.every(({ language }) => !!language) && new Set(lessons.map(({ language }) => language?.skill)).size === 3),
"Choose a matching language option and include grammar, vocabulary, and spoken practice lessons.")
  .refine(({ module, lessons, talentHunt, program, languageOption }) => {
    if (isLanguageModule(module)) return true;
    if (languageOption || lessons.some(({ language }) => !!language)) return false;
    if (module === "talent-hunt") return !!talentHunt && !program && lessons.length === 0;
    if (isAcademicProgram(module)) return !!program && !talentHunt && lessons.length === 0;
    return !talentHunt && !program && lessons.length > 0;
  }, "Provide the curriculum and calendar for a program, the schedule for a Talent Hunt, or at least one lesson for a regular course.");
const placement = z.strictObject({ organization: z.string().trim().min(1).max(160), role: z.string().trim().min(1).max(140) });
const report = z.strictObject({ summary: z.string().trim().min(10).max(3000) });
const internshipReview = z.strictObject({ approve: z.boolean(), note: z.string().trim().min(1).max(1000).optional() })
  .refine(({ approve, note }) => approve || !!note, "Add review feedback when returning a report.");

export function learningRouter(isReady: () => boolean, auth?: AuthOptions, accessMode: PaymentMode = "live") {
  const router = express.Router();
  const browser = auth && createBrowserAuth(auth.origin, auth.accessKey);
  const json = express.json({ limit: "750kb" });
  router.use([
    "/learning/catalog", "/me/learning", "/courses", "/enrollments", "/admin/courses", "/certificates/verify",
    ...modules.flatMap((module) => [`/${module}`, `/me/${module}`]),
  ], (request, response, next) => {
    response.setHeader("Cache-Control", "private, no-store");
    if (!isReady()) throw new HttpError(503, "LEARNING_UNAVAILABLE", "Learning is currently unavailable.");
    if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return next();
    if (!browser) throw new HttpError(503, "LEARNING_UNAVAILABLE", "Account access is currently unavailable.");
    browser.requireCsrf(request, response, next);
  });

  async function authorized(request: Request, ...roles: Role[]) {
    if (!browser) throw new HttpError(503, "LEARNING_UNAVAILABLE", "Account access is currently unavailable.");
    const user = await browser.signedInUser(request);
    requireRoles(user, ...roles);
    return user._id;
  }

  router.get("/learning/catalog", async (_request, response) => {
    response.json({ data: await catalog(), meta: {} });
  });

  router.get("/me/learning", async (request, response) => {
    const userId = await authorized(request, "student");
    response.json({ data: await enrollments(userId, accessMode), meta: {} });
  });

  router.get("/me/learning/:id", async (request, response) => {
    const userId = await authorized(request, "student");
    response.json({ data: await readEnrollment(userId, validate(id, request.params.id), accessMode), meta: {} });
  });

  router.get("/certificates/verify/:code", async (request, response) => {
    response.setHeader("X-Robots-Tag", "noindex, nofollow");
    const code = validate(certificateCode, request.params.code);
    await limit("verify-certificate", request.ip ?? "unknown", 120, 60_000);
    response.json({ data: await verifyCertificate(code, accessMode), meta: {} });
  });

  router.get("/enrollments/:id/certificate/pdf", async (request, response) => {
    const userId = await authorized(request, "student");
    if (!auth) throw new HttpError(503, "LEARNING_UNAVAILABLE", "Account access is currently unavailable.");
    const certificate = await ownedCertificate(userId, validate(id, request.params.id), accessMode);
    await limit("export-certificate", userId, 20, 60_000);
    response.attachment("course-certificate.pdf").send(await renderCertificatePdf(certificate, auth.origin));
  });

  for (const module of modules) {
    router.get(`/${module}`, async (request, response) => {
      const category = module === "competitive-coaching" ? validate(coachingCategory.optional(), request.query.category) : undefined;
      response.json({ data: await catalog(module, category), meta: {} });
    });
    router.get(`/${module}/:id`, async (request, response) => {
      response.json({ data: await publishedCourse(module, validate(id, request.params.id)), meta: {} });
    });
    router.post(`/${module}/requests`, json, async (request, response) => {
      const userId = await authorized(request, "student");
      const entry = module === "talent-hunt" ? validate(talentEntry, request.body) : undefined;
      const courseId = entry?.courseId ?? validate(requestForm, request.body).courseId;
      response.status(201).json({ data: await requestEnrollment(userId, module, courseId, accessMode, entry), meta: {} });
    });
    router.get(`/me/${module}`, async (request, response) => {
      const userId = await authorized(request, "student");
      response.json({ data: await enrollments(userId, accessMode, module), meta: {} });
    });
  }

  router.get("/courses/:id/lessons", async (request, response) => {
    const userId = await authorized(request, "student");
    response.json({ data: await courseLessons(userId, validate(id, request.params.id), accessMode), meta: {} });
  });
  router.put("/enrollments/:id/progress/:lessonId", async (request, response) => {
    const userId = await authorized(request, "student");
    const data = await completeLesson(userId, validate(id, request.params.id), validate(id, request.params.lessonId), accessMode);
    response.json({ data, meta: {} });
  });
  router.put("/enrollments/:id/speaking/:lessonId", async (request, response) => {
    const userId = await authorized(request, "student");
    const data = await completeSpeakingPractice(userId, validate(id, request.params.id), validate(id, request.params.lessonId), accessMode);
    response.json({ data, meta: {} });
  });
  router.post("/enrollments/:id/cancel", async (request, response) => {
    const userId = await authorized(request, "student");
    response.json({ data: await cancelRequest(userId, validate(id, request.params.id), accessMode), meta: {} });
  });

  router.get("/enrollments/:id/assessments", async (request, response) => {
    const userId = await authorized(request, "student");
    response.json({ data: await courseAssessments(userId, validate(id, request.params.id), accessMode), meta: {} });
  });
  router.get("/enrollments/:id/talent-rankings", async (request, response) => {
    const userId = await authorized(request, "student");
    response.json({ data: await talentRankings(userId, validate(id, request.params.id), accessMode), meta: {} });
  });
  router.get("/enrollments/:id/program", async (request, response) => {
    const userId = await authorized(request, "student");
    response.json({ data: await readProgramProgress(userId, validate(id, request.params.id), accessMode), meta: {} });
  });
  for (const action of ["placement", "report"] as const) {
    router.post(`/enrollments/:id/program/${action}`, json, async (request, response) => {
      const userId = await authorized(request, "student");
      const input = action === "placement" ? { type: "placement" as const, ...validate(placement, request.body) }
        : { type: "submit" as const, ...validate(report, request.body) };
      response.json({ data: await updateInternship(userId, validate(id, request.params.id), accessMode, input), meta: {} });
    });
  }
  router.post("/enrollments/:id/assessments/:assessmentId/attempts", async (request, response) => {
    const userId = await authorized(request, "student");
    const enrollmentId = validate(id, request.params.id);
    const assessmentId = validate(id, request.params.assessmentId);
    await limit("learning-assessment-start", userId, 30, 60_000);
    response.json({ data: await startAssessment(userId, enrollmentId, assessmentId, accessMode), meta: {} });
  });
  const attemptPath = "/enrollments/:id/assessment-attempts/:attemptId";
  router.get(attemptPath, async (request, response) => {
    const userId = await authorized(request, "student");
    const data = await readAssessmentAttempt(userId, validate(id, request.params.id), validate(id, request.params.attemptId), accessMode);
    response.json({ data, meta: {} });
  });
  for (const action of ["answers", "submit"] as const) {
    router.post(`${attemptPath}/${action}`, json, async (request, response) => {
      const userId = await authorized(request, "student");
      const data = await updateAssessmentAttempt(userId, validate(id, request.params.id), validate(id, request.params.attemptId),
        accessMode, validate(assessmentAnswers, request.body), action === "submit");
      response.json({ data, meta: {} });
    });
  }

  router.get("/admin/courses", async (request, response) => {
    await authorized(request, "admin", "super_admin");
    response.json({ data: await courses(undefined, true), meta: {} });
  });
  router.post("/admin/courses", json, async (request, response) => {
    await authorized(request, "admin", "super_admin");
    response.status(201).json({ data: await createCourse(validate(draft, request.body)), meta: {} });
  });
  router.patch("/admin/courses/:id", json, async (request, response) => {
    await authorized(request, "admin", "super_admin");
    const { status } = validate(publication, request.body);
    response.json({ data: await changePublication(validate(id, request.params.id), status), meta: {} });
  });
  router.get("/admin/courses/:id/internships", async (request, response) => {
    await authorized(request, "admin", "super_admin");
    response.json({ data: await programInternships(validate(id, request.params.id), accessMode), meta: {} });
  });
  router.patch("/admin/courses/:id/internships/:enrollmentId", json, async (request, response) => {
    await authorized(request, "admin", "super_admin");
    const { approve, note } = validate(internshipReview, request.body);
    const data = await reviewInternship(validate(id, request.params.id), validate(id, request.params.enrollmentId), accessMode, approve, note);
    response.json({ data, meta: {} });
  });
  const adminBank = "/admin/courses/:id/assessments";
  router.get(adminBank, async (request, response) => {
    await authorized(request, "admin", "super_admin");
    response.json({ data: await adminAssessments(validate(id, request.params.id)), meta: {} });
  });
  router.post(adminBank, json, async (request, response) => {
    await authorized(request, "admin", "super_admin");
    response.status(201).json({ data: await createAssessment(validate(id, request.params.id), validate(assessmentDraft, request.body)), meta: {} });
  });
  router.put(`${adminBank}/:assessmentId/draft`, json, async (request, response) => {
    await authorized(request, "admin", "super_admin");
    const data = await changeAssessment(validate(id, request.params.id), validate(id, request.params.assessmentId),
      { type: "edit", ...validate(editAssessment, request.body) });
    response.json({ data, meta: {} });
  });
  for (const action of ["publish", "version", "archive"] as const) {
    router.post(`${adminBank}/:assessmentId/${action}`, json, async (request, response) => {
      await authorized(request, "admin", "super_admin");
      const change = action === "publish" ? { type: action, ...validate(publishAssessment, request.body) } : { type: action };
      const data = await changeAssessment(validate(id, request.params.id), validate(id, request.params.assessmentId), change);
      response.json({ data, meta: {} });
    });
  }
  return router;
}
