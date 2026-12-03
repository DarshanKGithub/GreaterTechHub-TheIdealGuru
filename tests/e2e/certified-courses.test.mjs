import assert from "node:assert/strict";
import { checkAccessibility } from "./accessibility.mjs";
import test from "node:test";
import { chromium } from "playwright";
import { setup } from "./phase-one-fixture.mjs";
import { interceptCheckout } from "./razorpay-simulator.mjs";

const password = "Synthetic certified course password";
const button = (page, name) => page.getByRole("button", { name, exact: true });
const link = (page, name) => page.getByRole("link", { name, exact: true });
const heading = (page, name) => page.getByRole("heading", { name, exact: true, level: 1 });

async function login(page, origin, email) {
  await page.goto(`${origin}/login`);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await button(page, "Sign in").click();
}

test("Certified Courses enforce the ₹3,000 fee and issue verifiable certificates on completion", { timeout: 120_000 }, async (t) => {
  const { origin, sql, gateway, staffAccount, verificationLink } = await setup(t);
  const api = `${origin}/api/v1`;
  const browser = await chromium.launch({ executablePath: process.env.TIG_E2E_BROWSER_EXECUTABLE });
  try {
    const admin = await browser.newPage();
    const student = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const visitor = await browser.newPage();
    for (const page of [admin, student, visitor]) page.setDefaultTimeout(10_000);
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

    const title = "Spreadsheet fundamentals certificate course";
    const adminEmail = "certified-admin@example.test";
    const studentEmail = "certified-student@example.test";
    const totp = await staffAccount(adminEmail, password);
    await login(admin, origin, adminEmail);
    await admin.getByLabel("Authenticator code").fill(totp.generate());
    await button(admin, "Verify and sign in").click();
    await link(admin, "Administration").click();
    await link(admin, "Manage courses").click();
    await admin.getByLabel("Subject area").selectOption("certified-courses");
    await admin.getByText("₹3,000 per certified course", { exact: true }).waitFor();
    assert.equal(await admin.getByLabel("Price in rupees").count(), 0);
    await admin.getByLabel("Course title").fill(title);
    await admin.getByLabel("Description").fill("Learn foundational spreadsheet skills.");
    await admin.getByLabel("Lesson title").fill("Spreadsheet cells");
    await admin.getByLabel("Lesson content").fill("A cell is the intersection of a row and a column.");
    const creating = admin.waitForResponse((response) => response.url() === `${api}/admin/courses` && response.request().method() === "POST");
    await button(admin, "Save draft").click();
    const courseResponse = await creating;
    assert.equal(courseResponse.status(), 201);
    const course = (await courseResponse.json()).data;
    assert.equal(course.pricePaise, 300_000);
    await button(admin, `Publish ${title}`).click();
    await admin.getByText("Publish at least one required assessment for this certified course.", { exact: true }).waitFor();
    await link(admin, `Manage assessments for ${title}`).click();
    await heading(admin, `Assessments for ${title}`).waitFor();
    assert.equal(await admin.getByLabel("Passing is required to complete the course").isChecked(), true);
    assert.equal(await admin.getByLabel("Type").inputValue(), "assessment");

    const adminHeaders = await csrf(admin);
    const adminCall = (method, path, data, status) => send(admin, method, path, adminHeaders, data, status);
    const tampered = await adminCall("post", "/admin/courses", {
      module: "certified-courses", title: "Price override fixture", description: "A private draft.",
      pricePaise: 0, lessons: [{ title: "Lesson", content: "Fixture lesson." }],
    }, 201);
    assert.equal(tampered.pricePaise, 300_000);
    const bank = `/admin/courses/${course.id}/assessments`;
    async function publishAssessment(title, required) {
      const draft = await adminCall("post", bank, {
        title, kind: "assessment", durationMinutes: null, passPercent: 70, maxAttempts: 3, required,
        questions: [{
          id: "q", prompt: "Which term identifies an intersection in a spreadsheet?", correctOptionId: "a",
          options: [{ id: "a", text: "Cell" }, { id: "b", text: "Page" }],
        }],
      }, 201);
      await adminCall("post", `${bank}/${draft.id}/publish`, { version: 1, revision: 0 }, 200);
      return draft.id;
    }
    const optionalId = await publishAssessment("Optional refresher", false);
    assert.equal((await adminCall("patch", `/admin/courses/${course.id}`, { status: "published" }, 409)).code,
      "CERTIFICATION_ASSESSMENT_REQUIRED");
    const first = await publishAssessment("Required fundamentals check", true);
    assert.equal((await adminCall("patch", `/admin/courses/${course.id}`, { status: "published" }, 200)).pricePaise, 300_000);
    assert.equal((await adminCall("post", `${bank}/${first}/archive`, {}, 409)).code, "CERTIFICATION_ASSESSMENT_REQUIRED");
    const second = await publishAssessment("Required final assessment", true);

    await student.goto(`${origin}/register`);
    await student.getByLabel("Email address").fill(studentEmail);
    await button(student, "Send verification link").click();
    await student.goto(await verificationLink(studentEmail));
    await student.getByLabel("Name", { exact: true }).fill("Certified Student");
    await student.getByLabel("Password", { exact: true }).fill(password);
    await button(student, "Verify and create account").click();
    await student.getByText("Your account is ready. You can sign in now.").waitFor();
    await login(student, origin, studentEmail);
    await heading(student, "Membership exam").waitFor();
    const headers = await csrf(student);
    const call = (method, path, data, status) => send(student, method, path, headers, data, status);
    await student.goto(`${origin}/learning`);
    await student.getByLabel("Subject area").selectOption("certified-courses");
    await link(student, title).click();
    await heading(student, title).waitFor();
    await student.getByText("₹3,000", { exact: true }).waitFor();
    await student.getByText("Complete every lesson and pass all required assessments to earn a verifiable certificate.").waitFor();
    await button(student, "Enroll in course").click();
    await button(student, "Continue to payment").waitFor();
    const [pending] = await call("get", "/me/certified-courses", undefined, 200);
    assert.equal(pending.pricePaise, 300_000);
    assert.equal((await call("post", "/certified-courses/requests", { courseId: course.id }, 409)).code, "ENROLLMENT_EXISTS");
    await student.getByRole("navigation", { name: "Dashboard navigation" }).getByRole("link", { name: "My learning", exact: true }).click();
    await button(student, "Cancel request").click();
    await student.getByText("Cancelled · ₹3,000", { exact: true }).waitFor();
    await student.goto(`${origin}/learning/certified-courses/${course.id}`);
    await button(student, "Enroll in course").click();
    await button(student, "Continue to payment").click();
    await button(student, "Pay with Razorpay").click();
    await student.getByRole("dialog", { name: "Simulated Razorpay Checkout" }).waitFor();
    const paymentId = await student.evaluate(() => window.qaCheckout.order_id);
    assert.equal(gateway.orders.get(paymentId).amount, 300_000);
    await button(student, "Close checkout").click();
    const enrollmentPath = `/enrollments/${pending.id}`;
    await call("get", `/courses/${course.id}/lessons`, undefined, 404);
    await call("get", `${enrollmentPath}/assessments`, undefined, 404);
    const payment = gateway.authorize(paymentId);
    await gateway.webhook(origin, "certified-authorized", "payment.authorized", { payment: { entity: payment } });
    await call("get", `/courses/${course.id}/lessons`, undefined, 404);
    const paid = gateway.capture(payment);
    await gateway.webhook(origin, "certified-captured", "order.paid", { payment: { entity: payment }, order: { entity: paid } });
    await button(student, "Check payment status").click();
    await link(student, "Open lessons").click();
    await heading(student, title).waitFor();

    async function submit(assessmentId, optionId) {
      const attempt = await call("post", `${enrollmentPath}/assessments/${assessmentId}/attempts`, {}, 200);
      assert.equal(JSON.stringify(attempt).includes("correctOptionId"), false);
      return call("post", `${enrollmentPath}/assessment-attempts/${attempt.id}/submit`, {
        revision: 0, answers: [{ questionId: "q", optionId }],
      }, 200);
    }
    const state = () => call("get", `/me/learning/${pending.id}`, undefined, 200);
    assert.equal((await submit(first, "a")).result.passed, true);
    assert.equal((await state()).certificateCode, undefined);
    await button(student, "Mark as complete").click();
    await student.getByText("1 of 1 lessons completed", { exact: true }).waitFor();
    assert.equal((await submit(second, "b")).result.passed, false);
    assert.equal((await state()).status, "active");
    assert.equal((await student.request.get(`${api}${enrollmentPath}/certificate/pdf`)).status(), 404);
    await link(student, "Assessments").click();
    const final = student.getByRole("listitem").filter({ has: student.getByRole("heading", { name: "Required final assessment", exact: true }) });
    await final.getByRole("button", { name: "Start assessment", exact: true }).click();
    await student.getByRole("radio", { name: "Cell", exact: true }).check();
    await button(student, "Review submission").click();
    await button(student, "Submit and grade").click();
    await student.getByText("100% · Passed", { exact: true }).waitFor();
    const completed = await state();
    assert.deepEqual([completed.status, completed.passedRequiredAssessments, completed.requiredAssessments], ["completed", 2, 2]);
    assert.match(completed.certificateCode, /^[0-9a-f]{32}$/);
    const [unattempted] = await sql`SELECT count(*)::int AS count FROM learning_assessment_attempts
      WHERE enrollment_id = ${pending.id} AND assessment_id = ${optionalId}`;
    assert.equal(unattempted.count, 0);
    const certPath = `/certificates/verify/${completed.certificateCode}`;
    await visitor.goto(`${origin}${certPath}`);
    await visitor.getByRole("heading", { name: "Valid certificate" }).waitFor();
    await visitor.getByText("Certified Student", { exact: true }).waitFor();
    await checkAccessibility(visitor, "Public certificate verification");
    await link(student, "View course progress").click();
    const downloading = student.waitForEvent("download");
    await button(student, "Download certificate").click();
    assert.equal((await downloading).suggestedFilename(), "course-certificate.pdf");
    assert.equal((await visitor.request.get(`${api}${enrollmentPath}/certificate/pdf`)).status(), 401);

    const unpaid = await adminCall("post", "/certified-courses/requests", { courseId: course.id }, 201);
    const unpaidOrder = await adminCall("post", "/course-orders", { enrollmentId: unpaid.id }, 200);
    const openedCheckout = await adminCall("post", `/course-orders/${unpaidOrder.id}/payment`, {}, 200);
    await adminCall("patch", `/admin/courses/${course.id}`, { status: "archived" }, 200);
    assert.equal((await adminCall("post", `/course-orders/${unpaidOrder.id}/payment`, {}, 409)).code, "COURSE_UNAVAILABLE");
    gateway.capture(gateway.authorize(openedCheckout.orderId));
    const reconciled = await adminCall("post", `/course-orders/${unpaidOrder.id}/payment/reconcile`, {}, 200);
    assert.equal(reconciled.status, "fulfilled");
    assert.deepEqual(await call("get", "/certified-courses", undefined, 200), []);
    assert.equal((await state()).certificateCode, completed.certificateCode);
    payment.status = "refunded";
    payment.amount_refunded = payment.amount;
    await gateway.webhook(origin, "certified-refunded", "refund.processed", {
      payment: { entity: payment },
      refund: { entity: { id: "rfnd_certified", payment_id: payment.id, amount: payment.amount, currency: "INR", status: "processed" } },
    });
    const revoked = (await (await visitor.request.get(`${api}${certPath}`)).json()).data;
    assert.equal(revoked.status, "revoked");
    assert.equal((await student.request.get(`${api}${enrollmentPath}/certificate/pdf`)).status(), 404);
  } finally {
    await browser.close();
  }
});
