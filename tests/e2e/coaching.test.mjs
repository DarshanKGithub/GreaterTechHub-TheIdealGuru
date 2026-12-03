import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { checkAccessibility } from "./accessibility.mjs";
import test from "node:test";
import { chromium } from "playwright";
import { setup } from "./phase-one-fixture.mjs";
import { interceptCheckout } from "./razorpay-simulator.mjs";

const password = "Synthetic coaching course test password";
const button = (page, name) => page.getByRole("button", { name, exact: true });
const link = (page, name) => page.getByRole("link", { name, exact: true });
const heading = (page, name) => page.getByRole("heading", { name, exact: true, level: 1 });

async function login(page, origin, email) {
  await page.goto(`${origin}/login`);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await button(page, "Sign in").click();
}

const assessmentDraft = {
  title: "UPSC practice mock", kind: "mock_test", durationMinutes: 30, passPercent: 70, maxAttempts: 3, required: true,
  questions: [{
    id: "first-question", prompt: "Which example represents a public service?", correctOptionId: "a",
    options: [{ id: "a", text: "Public library" }, { id: "b", text: "Private advertisement" }],
  }],
};

test("Competitive Coaching supports category selection, timed mocks, results, and progress", { timeout: 120_000 }, async (t) => {
  const { origin, sql, gateway, staffAccount, verificationLink } = await setup(t);
  const api = `${origin}/api/v1`;
  const browser = await chromium.launch({ executablePath: process.env.TIG_E2E_BROWSER_EXECUTABLE });
  try {
    const admin = await browser.newPage();
    const student = await browser.newPage({ viewport: { width: 390, height: 844 } });
    for (const page of [admin, student]) page.setDefaultTimeout(10_000);
    await interceptCheckout(student);

    async function csrf(page) {
      const response = await page.request.get(`${api}/auth/csrf`);
      return { Origin: origin, "X-CSRF-Token": (await response.json()).data.token };
    }
    async function send(page, method, path, headers, data, status) {
      const response = await page.request[method](`${api}${path}`, { headers, data });
      const body = await response.json();
      assert.equal(response.status(), status, JSON.stringify(body));
      return body.data ?? body.error;
    }

    const adminEmail = "coaching-admin@example.test";
    const studentEmail = "coaching-student@example.test";
    const title = "UPSC public services practice";
    const totp = await staffAccount(adminEmail, password);
    await login(admin, origin, adminEmail);
    await admin.getByLabel("Authenticator code").fill(totp.generate());
    await button(admin, "Verify and sign in").click();
    await link(admin, "Administration").click();
    await link(admin, "Manage courses").click();
    await admin.getByLabel("Subject area").selectOption("competitive-coaching");
    assert.deepEqual(await admin.locator('select[name="coaching-category"] option').allTextContents(),
      ["Choose an exam", "UPSC", "SSC", "State PSC", "CLAT", "IIT-JEE", "NEET", "NET/JRF", "SI", "Constable"]);
    await admin.getByLabel("Exam category").selectOption("upsc");
    await admin.getByLabel("Course title").fill(title);
    await admin.getByLabel("Description").fill("A practice course with a timed mock.");
    await admin.getByLabel("Price in rupees").fill("750");
    await admin.getByLabel("Lesson title").fill("Public services");
    await admin.getByLabel("Lesson content").fill("A public library gives people access to learning resources.");
    await button(admin, "Save draft").click();
    await button(admin, `Publish ${title}`).click();
    await admin.getByText("Keep at least one required timed mock test published for this course.", { exact: true }).waitFor();
    await link(admin, `Manage assessments for ${title}`).click();
    await heading(admin, `Assessments for ${title}`).waitFor();
    const courseId = new URL(admin.url()).pathname.split("/").at(-2);
    const adminHeaders = await csrf(admin);
    const adminCall = (method, path, data, status) => send(admin, method, path, adminHeaders, data, status);
    const bank = `/admin/courses/${courseId}/assessments`;
    assert.equal((await adminCall("post", bank, { ...assessmentDraft, durationMinutes: null }, 400)).code,
      "COACHING_MOCK_TIME_REQUIRED");
    assert.equal(await admin.getByLabel("Type").inputValue(), "mock_test");
    assert.equal(await admin.getByLabel("Time limit in minutes").inputValue(), "30");
    assert.equal(await admin.getByLabel("Passing is required to complete the course").isChecked(), true);
    await admin.getByLabel("Assessment title").fill(assessmentDraft.title);
    await admin.getByRole("textbox", { name: "Question text", exact: true }).fill(assessmentDraft.questions[0].prompt);
    await admin.getByRole("textbox", { name: "Option 1", exact: true }).fill("Public library");
    await admin.getByRole("textbox", { name: "Option 2", exact: true }).fill("Private advertisement");
    await button(admin, "Save draft").click();
    await button(admin, "Publish assessment").click();
    await admin.getByText("Assessment published.", { exact: true }).waitFor();
    const { assessments: [mock] } = await adminCall("get", bank, undefined, 200);
    await link(admin, "Manage courses").click();
    await button(admin, `Publish ${title}`).click();
    await admin.getByText("Course published.", { exact: true }).waitFor();
    assert.equal((await adminCall("post", `${bank}/${mock.id}/archive`, {}, 409)).code, "COACHING_MOCK_REQUIRED");

    const neet = await adminCall("post", "/admin/courses", {
      module: "competitive-coaching", coachingCategory: "neet", title: "NEET preparation waitlist",
      description: "A coaching course awaiting its confirmed price.", pricePaise: null,
      lessons: [{ title: "Study planning", content: "Set aside time to revise each topic." }],
    }, 201);
    const neetMock = await adminCall("post", `/admin/courses/${neet.id}/assessments`, { ...assessmentDraft, title: "NEET practice mock" }, 201);
    await adminCall("post", `/admin/courses/${neet.id}/assessments/${neetMock.id}/publish`, { version: 1, revision: 0 }, 200);
    await adminCall("patch", `/admin/courses/${neet.id}`, { status: "published" }, 200);

    await student.goto(`${origin}/register`);
    await student.getByLabel("Email address").fill(studentEmail);
    await button(student, "Send verification link").click();
    await student.goto(await verificationLink(studentEmail));
    await student.getByLabel("Name", { exact: true }).fill("Coaching Student");
    await student.getByLabel("Password", { exact: true }).fill(password);
    await button(student, "Verify and create account").click();
    await student.getByText("Your account is ready. You can sign in now.").waitFor();
    await login(student, origin, studentEmail);
    await heading(student, "Membership exam").waitFor();
    const headers = await csrf(student);
    const call = (method, path, data, status) => send(student, method, path, headers, data, status);
    const listing = await call("get", "/competitive-coaching?category=upsc", undefined, 200);
    assert.deepEqual(listing.map(({ id, coachingCategory }) => [id, coachingCategory]), [[courseId, "upsc"]]);
    await call("get", "/competitive-coaching?category=unknown", undefined, 400);

    await student.goto(`${origin}/learning`);
    await student.getByLabel("Subject area").selectOption("competitive-coaching");
    await student.getByLabel("Exam category").selectOption("neet");
    await link(student, neet.title).click();
    await heading(student, neet.title).waitFor();
    await student.getByText("Price to be confirmed", { exact: true }).waitFor();
    await button(student, "Request enrollment").click();
    await link(student, "View enrollment request").waitFor();
    const [pending] = await call("get", "/me/competitive-coaching", undefined, 200);
    assert.equal((await call("post", "/course-orders", { enrollmentId: pending.id }, 409)).code, "COURSE_PAYMENT_UNAVAILABLE");
    await link(student, "View enrollment request").click();
    await button(student, "Cancel request").click();
    await student.getByText("Cancelled · Price to be confirmed", { exact: true }).waitFor();

    await link(student, "Course catalog").click();
    await student.getByLabel("Subject area").selectOption("competitive-coaching");
    await student.getByLabel("Exam category").selectOption("upsc");
    await link(student, title).click();
    await heading(student, title).waitFor();
    await button(student, "Enroll in course").click();
    await button(student, "Continue to payment").waitFor();
    const enrollment = (await call("get", "/me/competitive-coaching", undefined, 200)).find((item) => item.course.id === courseId);
    const enrollmentPath = `/enrollments/${enrollment.id}`;
    const startPath = `${enrollmentPath}/assessments/${mock.id}/attempts`;
    await call("post", startPath, {}, 404);
    await call("post", "/competitive-coaching/requests", { courseId }, 409);
    await button(student, "Continue to payment").click();
    await button(student, "Pay with Razorpay").click();
    await student.getByRole("dialog", { name: "Simulated Razorpay Checkout" }).waitFor();
    const razorpayId = await student.evaluate(() => window.qaCheckout.order_id);
    assert.equal(gateway.orders.get(razorpayId).amount, 75_000);
    await button(student, "Close checkout").click();
    const payment = gateway.authorize(razorpayId);
    const paid = gateway.capture(payment);
    await gateway.webhook(origin, "coaching-paid", "order.paid", { payment: { entity: payment }, order: { entity: paid } });
    await button(student, "Check payment status").click();
    await link(student, "Open lessons").click();
    await heading(student, title).waitFor();
    await student.getByText("A public library gives people access to learning resources.", { exact: true }).waitFor();
    await button(student, "Mark as complete").click();
    await student.getByText("1 of 1 lessons completed", { exact: true }).waitFor();
    await student.getByText("0 of 1 mock tests attempted · 0 passed", { exact: true }).waitFor();
    await link(student, "Mock tests").click();
    await heading(student, "UPSC mock tests").waitFor();
    await student.getByText("1 questions · 30 minutes · 70% to pass", { exact: true }).waitFor();
    const started = student.waitForResponse((response) => response.url() === `${api}${startPath}`);
    await button(student, "Start mock test").click();
    const firstText = await (await started).text();
    assert.doesNotMatch(firstText, /correctOptionId/);
    const attempt = JSON.parse(firstText).data;
    assert.ok(Math.abs(Date.parse(attempt.expiresAt) - Date.parse(attempt.serverTime) - 1_800_000) < 2_000);
    await student.getByRole("timer").waitFor();
    assert.ok(await student.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await checkAccessibility(student, "Competitive Coaching timed mock test");
    const firstPath = `${enrollmentPath}/assessment-attempts/${attempt.id}`;
    await adminCall("get", firstPath, undefined, 404);
    await sql`UPDATE learning_assessment_attempts SET expires_at = now() - interval '1 second' WHERE _id = ${attempt.id}`;
    assert.equal((await call("post", `${firstPath}/submit`, { revision: 0, answers: [] }, 409)).code, "ASSESSMENT_EXPIRED");
    await student.reload();
    await student.getByText("Time expired before submission. This attempt has no score.", { exact: true }).waitFor();

    async function grade(answer, expected, saveBeforeSubmit = false) {
      await link(student, "Back to assessments").click();
      await button(student, "Start mock test").click();
      await student.getByRole("timer").waitFor();
      await student.getByRole("radio", { name: answer, exact: true }).check();
      if (saveBeforeSubmit) {
        await student.route("**/assessment-attempts/*/answers", async (route) => {
          await delay(750);
          await route.continue();
        }, { times: 1 });
        const save = button(student, "Save answers");
        await save.click();
        assert.ok(await save.isDisabled());
        await student.getByText("Answers saved.", { exact: true }).waitFor();
        await student.reload();
        assert.ok(await student.getByRole("radio", { name: answer, exact: true }).isChecked());
      }
      await button(student, "Review submission").click();
      await button(student, "Submit and grade").click();
      await student.getByText(expected, { exact: true }).waitFor();
    }
    await grade("Private advertisement", "0% · Did not pass");
    const progress = () => call("get", `/me/learning/${enrollment.id}`, undefined, 200);
    assert.equal((await progress()).status, "active");
    assert.deepEqual((await progress()).coachingProgress, { mockTests: 1, attemptedMockTests: 1, passedMockTests: 0 });
    await grade("Public library", "100% · Passed", true);
    await student.reload();
    await student.getByText("100% · Passed", { exact: true }).waitFor();
    assert.equal((await call("post", startPath, {}, 409)).code, "ASSESSMENT_ATTEMPT_LIMIT");
    await link(student, "Back to assessments").click();
    await heading(student, "UPSC mock tests").waitFor();
    for (const outcome of ["0% · Did not pass", "100% · Passed", "Expired"]) {
      await student.getByText(outcome, { exact: true }).waitFor();
    }
    await link(student, "My learning").click();
    await student.getByText("1 of 1 mock tests attempted · 1 passed", { exact: true }).waitFor();
    assert.equal((await progress()).status, "completed");
    assert.match((await progress()).certificateCode, /^[a-f0-9]{32}$/);
    await adminCall("patch", `/admin/courses/${courseId}`, { status: "archived" }, 200);
    assert.deepEqual(await call("get", "/competitive-coaching?category=upsc", undefined, 200), []);
    assert.equal((await call("get", `${enrollmentPath}/assessments`, undefined, 200)).attempts.length, 3);
  } finally {
    await browser.close();
  }
});
