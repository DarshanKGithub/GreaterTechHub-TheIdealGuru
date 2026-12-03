import { classAttendanceStatuses, type Role } from "@tig/contracts";
import express, { type Request } from "express";
import { z } from "zod";
import { HttpError } from "../../http-error.js";
import { createBrowserAuth } from "../auth/browser-auth.js";
import { requireRoles } from "../auth/roles.js";
import type { AuthOptions } from "../auth/router.js";
import { email, validate } from "../auth/validation.js";
import { assignStudent, assignTeacher, classRoster, createClass, listClasses, listStudentClasses, removeStudent } from "./classes.js";
import { createClassAssessment, saveClassAttendance, saveLesson, saveMark, studentClass, teacherClass, updateClassAssessment } from "./work.js";
import { teacherOverview } from "./overview.js";
import { changeLiveSession, createLiveSession, listClassSessions } from "./sessions.js";

const id = z.string().regex(/^[a-f0-9]{24}$/);
const title = z.string().trim().min(1).max(140);
const teacherForm = z.strictObject({ teacherEmail: email });
const createForm = teacherForm.extend({ title });
const studentForm = z.strictObject({ studentEmail: email });
const lessonForm = z.strictObject({ title, content: z.string().trim().min(1).max(6000) });
const assessmentForm = z.strictObject({ title, instructions: z.string().trim().min(1).max(6000), dueOn: z.iso.date().nullable() });
const newAssessment = assessmentForm.extend({ maxPoints: z.number().int().min(1).max(1000) });
const markForm = z.strictObject({ points: z.number().int().min(0).max(1000) });
const attendanceForm = z.strictObject({ day: z.iso.date(), status: z.enum(classAttendanceStatuses) });
const dateQuery = z.strictObject({ day: z.iso.date().optional() });
const today = () => new Date().toISOString().slice(0, 10);
const sessionDraft = z.strictObject({
  title: title.refine((value) => !/[\r\n\u0000]/u.test(value), "Enter a single-line session title."),
  startsAt: z.iso.datetime({ offset: true }),
  endsAt: z.iso.datetime({ offset: true }),
  meetingUrl: z.string().trim().max(2048).refine((value) => {
    const parsed = URL.parse(value);
    return /^https:\/\//i.test(value) && parsed?.protocol === "https:" &&
      !parsed.username && !parsed.password && !/[\u0000-\u001f\u007f]/u.test(value);
  }, "Enter an HTTPS meeting link.").transform((value) => new URL(value).href).pipe(z.string().max(2048)),
});
const version = z.number().int().nonnegative().max(2_147_483_646);
const sessionChange = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("reschedule"), revision: version, draft: sessionDraft }),
  z.strictObject({ action: z.literal("cancel"), revision: version }),
]);

export function teachingRouter(isReady: () => boolean, auth?: AuthOptions) {
  const router = express.Router();
  const admin = "/admin/classes";
  const teacher = "/teacher/classes";
  const student = "/me/classes";
  const overview = "/teacher/overview";
  const paths = [admin, teacher, student, overview];
  router.use(paths, (_request, response, next) => {
    response.setHeader("Cache-Control", "private, no-store");
    if (!auth || !isReady()) throw new HttpError(503, "CLASSES_UNAVAILABLE", "Classes are temporarily unavailable.");
    next();
  });
  if (!auth) return router;
  const { requireCsrf, signedInUser } = createBrowserAuth(auth.origin, auth.accessKey);
  router.use(paths, requireCsrf, express.json({ limit: "48kb" }));

  async function authorized(request: Request, ...roles: Role[]) {
    const user = await signedInUser(request);
    requireRoles(user, ...roles);
    return user._id;
  }

  router.use(admin, async (request, _response, next) => {
    await authorized(request, "admin", "super_admin");
    next();
  });
  router.get(admin, async (_request, response) => response.json({ data: await listClasses(), meta: {} }));
  router.post(admin, async (request, response) => {
    const { title, teacherEmail } = validate(createForm, request.body);
    response.status(201).json({ data: await createClass(title, teacherEmail), meta: {} });
  });
  router.get(`${admin}/:id`, async (request, response) =>
    response.json({ data: await classRoster(validate(id, request.params.id)), meta: {} }));
  router.put(`${admin}/:id/teacher`, async (request, response) =>
    response.json({ data: await assignTeacher(validate(id, request.params.id), validate(teacherForm, request.body).teacherEmail), meta: {} }));
  router.put(`${admin}/:id/students`, async (request, response) =>
    response.json({ data: await assignStudent(validate(id, request.params.id), validate(studentForm, request.body).studentEmail), meta: {} }));
  router.delete(`${admin}/:id/students/:studentId`, async (request, response) => {
    await removeStudent(validate(id, request.params.id), validate(id, request.params.studentId));
    response.status(204).end();
  });

  router.get(overview, async (request, response) =>
    response.json({ data: await teacherOverview(await authorized(request, "teacher"), today()), meta: {} }));
  router.get(teacher, async (request, response) =>
    response.json({ data: await listClasses({ teacherId: await authorized(request, "teacher") }), meta: {} }));
  router.get(`${teacher}/:id`, async (request, response) => {
    const teacherId = await authorized(request, "teacher");
    const day = validate(dateQuery, request.query).day ?? today();
    response.json({ data: await teacherClass(teacherId, validate(id, request.params.id), day), meta: {} });
  });
  router.get(`${teacher}/:id/sessions`, async (request, response) => {
    const teacherId = await authorized(request, "teacher");
    response.json({ data: await listClassSessions(validate(id, request.params.id), { teacherId }), meta: {} });
  });
  router.post(`${teacher}/:id/sessions`, async (request, response) => {
    const teacherId = await authorized(request, "teacher");
    const session = await createLiveSession(teacherId, validate(id, request.params.id), validate(sessionDraft, request.body));
    response.status(201).json({ data: session, meta: {} });
  });
  router.patch(`${teacher}/:id/sessions/:sessionId`, async (request, response) => {
    const teacherId = await authorized(request, "teacher");
    const { revision, ...change } = validate(sessionChange, request.body);
    const session = await changeLiveSession(teacherId, validate(id, request.params.id), validate(id, request.params.sessionId), revision, change);
    response.json({ data: session, meta: {} });
  });
  router.post(`${teacher}/:id/lessons`, async (request, response) => {
    const data = await saveLesson(await authorized(request, "teacher"), validate(id, request.params.id), validate(lessonForm, request.body));
    response.status(201).json({ data, meta: {} });
  });
  router.patch(`${teacher}/:id/lessons/:lessonId`, async (request, response) => {
    const data = await saveLesson(await authorized(request, "teacher"), validate(id, request.params.id),
      validate(lessonForm, request.body), validate(id, request.params.lessonId));
    response.json({ data, meta: {} });
  });
  router.post(`${teacher}/:id/assessments`, async (request, response) => {
    const data = await createClassAssessment(await authorized(request, "teacher"), validate(id, request.params.id),
      validate(newAssessment, request.body));
    response.status(201).json({ data, meta: {} });
  });
  router.patch(`${teacher}/:id/assessments/:assessmentId`, async (request, response) => {
    const data = await updateClassAssessment(await authorized(request, "teacher"), validate(id, request.params.id),
      validate(id, request.params.assessmentId), validate(assessmentForm, request.body));
    response.json({ data, meta: {} });
  });
  router.put(`${teacher}/:id/assessments/:assessmentId/marks/:studentId`, async (request, response) => {
    await saveMark(await authorized(request, "teacher"), validate(id, request.params.id),
      validate(id, request.params.assessmentId), validate(id, request.params.studentId), validate(markForm, request.body).points);
    response.status(204).end();
  });
  router.put(`${teacher}/:id/students/:studentId/attendance`, async (request, response) => {
    const teacherId = await authorized(request, "teacher");
    const { day, status } = validate(attendanceForm, request.body);
    await saveClassAttendance(teacherId, validate(id, request.params.id), validate(id, request.params.studentId), day, status);
    response.status(204).end();
  });

  router.get(student, async (request, response) =>
    response.json({ data: await listStudentClasses(await authorized(request, "student")), meta: {} }));
  router.get(`${student}/:id`, async (request, response) =>
    response.json({ data: await studentClass(await authorized(request, "student"), validate(id, request.params.id)), meta: {} }));
  router.get(`${student}/:id/sessions`, async (request, response) => {
    const studentId = await authorized(request, "student");
    response.json({ data: await listClassSessions(validate(id, request.params.id), { studentId }), meta: {} });
  });
  return router;
}
