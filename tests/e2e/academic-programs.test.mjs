import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { checkAccessibility } from "./accessibility.mjs";
import { setup } from "./phase-one-fixture.mjs";

const password = "Synthetic academic program password";
const button = (page, name) => page.getByRole("button", { name, exact: true });
const link = (page, name) => page.getByRole("link", { name, exact: true });
const heading = (page, name) => page.getByRole("heading", { name, exact: true, level: 1 });

async function login(page, origin, email) {
  await page.goto(`${origin}/login`);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await button(page, "Sign in").click();
}

function programDraft(module, title, dates) {
  return {
    module, title, description: "Four subjects with eight lectures each.", pricePaise: 125_000, lessons: [],
    program: {
      ...dates,
      subjects: ["English", "Mathematics", "Science", "Social studies"].map((subject) => ({
        title: subject,
        lectures: Array.from({ length: 8 }, (_, index) => ({
          title: `${subject} lecture ${index + 1}`, content: `${subject} lesson materials for part ${index + 1}.`,
        })),
      })),
    },
  };
}

test("Schooling and College Programs schedule exams and track release, internship review, and progression", { timeout: 120_000 }, async (t) => {
  const { origin, sql, gateway, staffAccount, verificationLink } = await setup(t);
  const api = `${origin}/api/v1`;
  const browser = await chromium.launch({ executablePath: process.env.TIG_E2E_BROWSER_EXECUTABLE });
  try {
    const admin = await browser.newPage({ reducedMotion: "reduce" });
    const student = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
    for (const page of [admin, student]) page.setDefaultTimeout(10_000);
    const adminEmail = "academic-admin@example.test";
    const studentEmail = "academic-student@example.test";
    const totp = await staffAccount(adminEmail, password);
    await login(admin, origin, adminEmail);
    await admin.getByLabel("Authenticator code").fill(totp.generate());
    await button(admin, "Verify and sign in").click();
    await link(admin, "Administration").waitFor();

    async function csrf(page) {
      const response = await page.request.get(`${api}/auth/csrf`);
      return { Origin: origin, "X-CSRF-Token": (await response.json()).data.token };
    }
    const adminHeaders = await csrf(admin);
    async function send(page, method, path, headers, data, status) {
      const response = await page.request[method](`${api}${path}`, { headers, data });
      const body = await response.json();
      assert.equal(response.status(), status, JSON.stringify(body));
      return body.data ?? body.error;
    }
    const adminCall = (method, path, data, status) => send(admin, method, path, adminHeaders, data, status);
    async function create(draft, beforePublishing) {
      const course = await adminCall("post", "/admin/courses", draft, 201);
      assert.equal(course.pricePaise, 250_000);
      assert.equal(course.lessonCount, 32);
      const assessment = await adminCall("post", `/admin/courses/${course.id}/assessments`, {
        title: "Scheduled final", kind: "assessment", durationMinutes: 30, passPercent: 70, maxAttempts: 2, required: true,
        questions: [{ id: "q1", prompt: "What is 2 + 2?", correctOptionId: "a", options: [{ id: "a", text: "Four" }, { id: "b", text: "Five" }] }],
      }, 201);
      await adminCall("post", `/admin/courses/${course.id}/assessments/${assessment.id}/publish`, { version: 1, revision: 0 }, 200);
      await beforePublishing?.(course);
      await adminCall("patch", `/admin/courses/${course.id}`, { status: "published" }, 200);
      return { ...course, assessmentId: assessment.id };
    }
    const schoolDates = {
      startsOn: "2032-01-01", examOpensAt: "2032-09-10T09:00:00Z", examClosesAt: "2032-09-10T10:00:00Z",
      resultsAt: "2032-09-18T10:00:00Z", internshipStartsOn: "2032-09-20",
    };
    const badDate = await adminCall("post", "/admin/courses", programDraft("schooling", "Bad calendar", {
      ...schoolDates, examOpensAt: "2032-08-01T09:00:00Z",
    }), 400);
    assert.equal(badDate.code, "INVALID_PROGRAM_CALENDAR");
    const badRelease = await adminCall("post", "/admin/courses", programDraft("schooling", "Late release", {
      ...schoolDates, resultsAt: "2032-09-21T10:00:00Z",
    }), 400);
    assert.equal(badRelease.code, "INVALID_PROGRAM_CALENDAR");
    const school = await create(programDraft("schooling", "Schooling session one", schoolDates));
    assert.deepEqual([school.program.endsOn, school.program.internshipEndsOn], ["2032-11-01", "2032-11-20"]);
    const next = await create(programDraft("schooling", "Schooling session two", {
      startsOn: "2032-11-01", examOpensAt: "2033-07-10T09:00:00Z", examClosesAt: "2033-07-10T10:00:00Z",
      internshipStartsOn: "2033-07-11", previousSessionId: school.id,
    }));
    await admin.goto(`${origin}/admin/courses`);
    await admin.getByLabel("Subject area").selectOption("college-programs");
    await admin.getByText(/The session ends ten calendar months after the start date\. The exam takes place in month 5\./).waitFor();
    assert.equal(await admin.getByLabel("Session end date").count(), 0);
    const collegeDates = {
      startsOn: "2032-01-01", examOpensAt: "2032-05-10T09:00:00Z", examClosesAt: "2032-05-10T10:00:00Z",
      internshipStartsOn: "2032-05-11",
    };
    const invalidDuration = await adminCall("post", "/admin/courses", programDraft("college-programs", "Short college term", {
      ...collegeDates, endsOn: "2032-06-10",
    }), 400);
    assert.equal(invalidDuration.code, "INVALID_PROGRAM_DURATION");
    assert.match(invalidDuration.message, /2032-11-01/);
    const invalidCollegeExam = await adminCall("post", "/admin/courses", programDraft("college-programs", "Exam crosses out of month five", {
      ...collegeDates, examOpensAt: "2032-05-31T23:00:00Z", examClosesAt: "2032-06-01T01:00:00Z", internshipStartsOn: "2032-06-02",
    }), 400);
    assert.equal(invalidCollegeExam.code, "INVALID_PROGRAM_CALENDAR");
    const monthEnd = await adminCall("post", "/admin/courses", programDraft("college-programs", "Month-end college calendar", {
      startsOn: "2032-01-31", examOpensAt: "2032-06-02T09:00:00Z", examClosesAt: "2032-06-02T10:00:00Z",
      internshipStartsOn: "2032-07-31",
    }), 201);
    assert.deepEqual([monthEnd.program.endsOn, monthEnd.program.internshipEndsOn], ["2032-11-30", "2032-09-30"]);
    const college = await create(programDraft("college-programs", "College semester one", collegeDates), async ({ id, program }) => {
      await sql`UPDATE learning_academic_programs SET ends_on = '2032-06-10' WHERE course_id = ${id}`;
      const legacyDraft = await adminCall("patch", `/admin/courses/${id}`, { status: "published" }, 409);
      assert.equal(legacyDraft.code, "INVALID_PROGRAM_DURATION");
      await sql`UPDATE learning_academic_programs SET ends_on = ${program.endsOn} WHERE course_id = ${id}`;
    });
    assert.deepEqual([college.program.endsOn, college.program.internshipEndsOn], ["2032-11-01", "2032-07-11"]);
    const nextCollegeDates = {
      startsOn: "2032-11-01", endsOn: "2033-09-01", examOpensAt: "2033-03-10T09:00:00Z",
      examClosesAt: "2033-03-10T10:00:00Z", internshipStartsOn: "2033-03-11", previousSessionId: college.id,
    };
    const overlappingCollege = await adminCall("post", "/admin/courses", programDraft("college-programs", "Overlapping next session", {
      ...nextCollegeDates, startsOn: "2032-10-31", endsOn: undefined,
    }), 400);
    assert.equal(overlappingCollege.code, "INVALID_PREVIOUS_SESSION");
    const nextCollege = await create(programDraft("college-programs", "College semester two", nextCollegeDates));

    async function register(page, email, name) {
      await page.goto(`${origin}/register`);
      await page.getByLabel("Email address").fill(email);
      await button(page, "Send verification link").click();
      await page.goto(await verificationLink(email));
      await page.getByLabel("Name", { exact: true }).fill(name);
      await page.getByLabel("Password", { exact: true }).fill(password);
      await button(page, "Verify and create account").click();
      await page.getByText("Your account is ready. You can sign in now.").waitFor();
      await login(page, origin, email);
      await heading(page, "Membership exam").waitFor();
      const headers = await csrf(page);
      return (method, path, data, status) => send(page, method, path, headers, data, status);
    }
    const call = await register(student, studentEmail, "Academic Student");
    const collegeStudent = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
    collegeStudent.setDefaultTimeout(10_000);
    const collegeCall = await register(collegeStudent, "college-student@example.test", "College Student");
    const nextRequest = "/schooling/requests";
    const nextCollegeRequest = "/college-programs/requests";
    assert.equal((await call("post", nextRequest, { courseId: next.id }, 403)).code, "PROGRAM_PREREQUISITE_REQUIRED");
    assert.equal((await collegeCall("post", nextCollegeRequest, { courseId: nextCollege.id }, 403)).code, "PROGRAM_PREREQUISITE_REQUIRED");
    async function enroll(course, customer = call) {
      const enrollment = await customer("post", `/${course.module}/requests`, { courseId: course.id }, 201);
      const order = await customer("post", "/course-orders", { enrollmentId: enrollment.id }, 200);
      const upstream = await customer("post", `/course-orders/${order.id}/payment`, {}, 200);
      assert.equal(upstream.amountPaise, 250_000);
      const payment = gateway.authorize(upstream.orderId);
      const paid = gateway.capture(payment);
      await gateway.webhook(origin, `academic-${enrollment.id}`, "order.paid", { payment: { entity: payment }, order: { entity: paid } });
      return enrollment.id;
    }
    const enrollmentId = await enroll(school);
    const collegeId = await enroll(college);
    const passingCollegeId = await enroll(college, collegeCall);
    const collegePath = `/enrollments/${passingCollegeId}`;
    const path = `/enrollments/${enrollmentId}`;
    const attemptStart = (enrollment, course) => `/enrollments/${enrollment}/assessments/${course.assessmentId}/attempts`;
    assert.equal((await call("post", attemptStart(enrollmentId, school), {}, 409)).code, "PROGRAM_EXAM_CLOSED");
    await student.goto(`${origin}/learning/my/${enrollmentId}`);
    await heading(student, school.title).waitFor();
    await student.getByRole("heading", { name: "Mathematics", exact: true }).waitFor();
    await button(student, "Mathematics lecture 8").click();
    await student.getByText("Mathematics lesson materials for part 8.").waitFor();
    const lessons = await call("get", `/courses/${school.id}/lessons`, undefined, 200);
    assert.equal(lessons.filter(({ subject }) => subject === "Science").length, 8);
    for (const lesson of lessons) await call("put", `${path}/progress/${lesson.id}`, {}, 200);
    const collegeLessons = await collegeCall("get", `/courses/${college.id}/lessons`, undefined, 200);
    for (const lesson of collegeLessons) await collegeCall("put", `${collegePath}/progress/${lesson.id}`, {}, 200);

    // Advance the fixture clock windows without waiting through an academic year.
    for (const course of [school, college]) {
      await sql`UPDATE learning_academic_programs SET exam_opens_at = now() - interval '1 minute',
        exam_closes_at = now() + interval '9 minutes', results_at = now() + interval '1 hour' WHERE course_id = ${course.id}`;
    }
    await link(student, "Assessments").click();
    await heading(student, "Scheduled program exam").waitFor();
    await button(student, "Start assessment").click();
    await student.getByRole("radio", { name: "Four", exact: true }).check();
    const attemptId = new URL(student.url()).pathname.split("/").at(-1);
    await button(student, "Review submission").click();
    await button(student, "Submit and grade").click();
    await student.getByText("Exam submitted. Results will be released", { exact: false }).waitFor();
    assert.equal((await call("get", `${path}/assessment-attempts/${attemptId}`, undefined, 200)).result, undefined);
    assert.equal((await call("post", nextRequest, { courseId: next.id }, 403)).code, "PROGRAM_PREREQUISITE_REQUIRED");
    const attempt = await call("post", attemptStart(collegeId, college), {}, 200);
    await call("post", `/enrollments/${collegeId}/assessment-attempts/${attempt.id}/submit`, { answers: [], revision: 0 }, 200);
    const passingAttempt = await collegeCall("post", attemptStart(passingCollegeId, college), {}, 200);
    const passingAttemptPath = `${collegePath}/assessment-attempts/${passingAttempt.id}`;
    const submitted = await collegeCall("post", `${passingAttemptPath}/submit`, {
      answers: [{ questionId: "q1", optionId: "a" }], revision: 0,
    }, 200);
    assert.equal(submitted.result, undefined);
    for (const course of [school, college]) {
      await sql`UPDATE learning_academic_programs SET exam_opens_at = now() - interval '2 minutes',
        exam_closes_at = now() - interval '1 minute', results_at = now() - interval '30 seconds',
        internship_starts_on = (now() AT TIME ZONE 'UTC')::date - 1, internship_ends_on = (now() AT TIME ZONE 'UTC')::date + 1
        WHERE course_id = ${course.id}`;
    }
    await student.reload();
    await student.getByText("100% · Passed", { exact: true }).waitFor();
    const failed = await call("get", `/enrollments/${collegeId}/assessment-attempts/${attempt.id}`, undefined, 200);
    assert.deepEqual([failed.result.passed, failed.result.scorePercent], [false, 0]);
    assert.equal((await call("post", `/enrollments/${collegeId}/program/placement`, { organization: "Example", role: "Intern" }, 409)).code,
      "INTERNSHIP_START_UNAVAILABLE");
    assert.equal((await call("post", nextCollegeRequest, { courseId: nextCollege.id }, 403)).code, "PROGRAM_PREREQUISITE_REQUIRED");
    const released = await collegeCall("get", passingAttemptPath, undefined, 200);
    assert.deepEqual([released.result.passed, released.result.scorePercent], [true, 100]);
    await collegeCall("post", nextCollegeRequest, { courseId: nextCollege.id }, 201);
    await collegeStudent.goto(`${origin}/learning/my/${passingCollegeId}`);
    await link(collegeStudent, `Next session · ${nextCollege.title}`).waitFor();
    await checkAccessibility(collegeStudent, "College internship and next session");
    await collegeStudent.getByLabel("Internship organization").fill("Community College");
    await collegeStudent.getByLabel("Internship role").fill("Research assistant");
    await button(collegeStudent, "Register placement").click();
    await collegeStudent.getByText("Internship in progress", { exact: true }).waitFor();

    await link(student, "View course progress").click();
    await link(student, `Next session · ${next.title}`).waitFor();
    await call("post", nextRequest, { courseId: next.id }, 201);
    await student.getByLabel("Internship organization").fill("Community Learning Centre");
    await student.getByLabel("Internship role").fill("Learning assistant");
    await button(student, "Register placement").click();
    await student.getByText("Internship in progress", { exact: true }).waitFor();
    assert.equal((await call("post", `${path}/program/report`, { summary: "An early internship report." }, 409)).code,
      "INTERNSHIP_SUBMISSION_UNAVAILABLE");
    await sql`UPDATE learning_academic_programs SET internship_ends_on = (now() AT TIME ZONE 'UTC')::date WHERE course_id = ${school.id}`;
    await student.reload();
    await student.getByLabel("Internship report").fill("Prepared subject materials and assisted student learning.");
    await button(student, "Submit internship report").click();
    await student.getByText("Report submitted for review", { exact: true }).waitFor();
    assert.equal((await call("get", `/me/learning/${enrollmentId}`, undefined, 200)).status, "active");
    await admin.goto(`${origin}/admin/courses/${school.id}/internships`);
    await heading(admin, `Internships for ${school.title}`).waitFor();
    await admin.getByText("Academic Student", { exact: true }).waitFor();
    await button(admin, "Approve internship").click();
    await admin.getByText("Internship approved.", { exact: true }).waitFor();
    await student.reload();
    await student.getByText("Internship completed", { exact: true }).waitFor();
    await student.getByText("32 of 32 lessons completed · Course complete", { exact: true }).waitFor();
    assert.match((await call("get", `/me/learning/${enrollmentId}`, undefined, 200)).certificateCode, /^[a-f0-9]{32}$/);
    await sql`UPDATE learning_academic_programs SET internship_ends_on = (now() AT TIME ZONE 'UTC')::date WHERE course_id = ${college.id}`;
    await collegeStudent.reload();
    await collegeStudent.getByLabel("Internship report").fill("Collected and summarized course materials for the research team.");
    await button(collegeStudent, "Submit internship report").click();
    await collegeStudent.getByText("Report submitted for review", { exact: true }).waitFor();
    await admin.goto(`${origin}/admin/courses/${college.id}/internships`);
    await admin.getByText("College Student", { exact: true }).waitFor();
    await button(admin, "Approve internship").click();
    await admin.getByText("Internship approved.", { exact: true }).waitFor();
    await collegeStudent.reload();
    await collegeStudent.getByText("32 of 32 lessons completed · Course complete", { exact: true }).waitFor();
    assert.match((await collegeCall("get", `/me/learning/${passingCollegeId}`, undefined, 200)).certificateCode, /^[a-f0-9]{32}$/);
  } finally {
    await browser.close();
  }
});
