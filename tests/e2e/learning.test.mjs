import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { setup } from "./phase-one-fixture.mjs";
import { interceptCheckout } from "./razorpay-simulator.mjs";

const password = "Synthetic learning QA password";
const button = (page, name) => page.getByRole("button", { name, exact: true });
const link = (page, name) => page.getByRole("link", { name, exact: true });
const dashboardLink = (page, name) =>
  page.getByRole("navigation", { name: "Dashboard navigation" }).getByRole("link", { name, exact: true });
const heading = (page, name) => page.getByRole("heading", { name, exact: true });

async function login(page, origin, email) {
  await page.goto(`${origin}/login`);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await button(page, "Sign in").click();
}

test("published learning courses support free enrollment and paid checkout on PostgreSQL", { timeout: 120_000 }, async (t) => {
  const fixture = await setup(t);
  const { origin, gateway, sql } = fixture;
  const browser = await chromium.launch({ executablePath: process.env.TIG_E2E_BROWSER_EXECUTABLE });
  try {
    const operator = await browser.newPage({ reducedMotion: "reduce" });
    const student = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
    const visitor = await browser.newPage({ reducedMotion: "reduce" });
    for (const page of [operator, student, visitor]) page.setDefaultTimeout(10_000);
    await interceptCheckout(student);
    const operatorEmail = "learning-admin@example.test";
    const studentEmail = "learning-student@example.test";
    const freeTitle = "Conversational English starter";
    const paidTitle = "Business English";
    await fixture.legacyCourseDraft(freeTitle, 0, ["Introduce yourself in one sentence.", "Describe a regular activity."]);
    await fixture.legacyCourseDraft(paidTitle, 200_000, ["Write a brief business introduction."]);
    const totp = await fixture.staffAccount(operatorEmail, password);
    await login(operator, origin, operatorEmail);
    await operator.getByLabel("Authenticator code").fill(totp.generate());
    await button(operator, "Verify and sign in").click();
    await link(operator, "Administration").click();
    await link(operator, "Manage courses").click();

    await visitor.goto(`${origin}/learning`);
    await visitor.getByRole("heading", { name: "No courses published yet", exact: true }).waitFor();
    await button(operator, `Publish ${freeTitle}`).click();
    await operator.getByText("Course published.", { exact: true }).waitFor();
    await button(operator, `Publish ${paidTitle}`).click();
    await button(operator, `Publish ${paidTitle}`).waitFor({ state: "hidden" });

    await visitor.reload();
    await link(visitor, freeTitle).click();
    await visitor.getByRole("heading", { name: freeTitle, exact: true, level: 1 }).waitFor();
    const course = new URL(visitor.url()).pathname.split("/").at(-1);
    const publicResponse = await visitor.request.get(`${origin}/api/v1/english-language/${course}`);
    const publicBody = await publicResponse.text();
    assert.equal(publicResponse.status(), 200, publicBody);
    assert.doesNotMatch(publicBody, /Introduce yourself/);
    assert.equal((await visitor.request.get(`${origin}/api/v1/courses/${course}/lessons`)).status(), 401);

    await student.goto(`${origin}/register`);
    await student.getByLabel("Email address").fill(studentEmail);
    await button(student, "Send verification link").click();
    await student.goto(await fixture.verificationLink(studentEmail));
    await student.getByLabel("Name", { exact: true }).fill("Learning Student");
    await student.getByLabel("Password", { exact: true }).fill(password);
    await button(student, "Verify and create account").click();
    await student.getByText("Your account is ready. You can sign in now.").waitFor();
    await login(student, origin, studentEmail);
    await heading(student, "Membership exam").waitFor();
    assert.equal((await student.request.get(`${origin}/api/v1/admin/courses`)).status(), 403);
    assert.equal((await student.request.get(`${origin}/api/v1/courses/${course}/lessons`)).status(), 404);
    await student.goto(`${origin}/learning`);
    await link(student, freeTitle).click();
    await button(student, "Enroll for free").click();
    await link(student, "Open lessons").click();
    await student.getByText("Introduce yourself in one sentence.", { exact: true }).waitFor();
    const enrollmentId = new URL(student.url()).pathname.split("/").at(-1);
    assert.equal((await operator.request.get(`${origin}/api/v1/me/learning/${enrollmentId}`)).status(), 404);
    await button(student, "Mark as complete").click();
    await student.getByText("1 of 2 lessons completed", { exact: true }).waitFor();
    await student.reload();
    await student.getByText("Describe a regular activity.", { exact: true }).waitFor();
    await button(student, "Mark as complete").click();
    await student.getByText("2 of 2 lessons completed · Course complete", { exact: true }).waitFor();
    await dashboardLink(student, "Course catalog").click();
    await link(student, freeTitle).click();
    await button(student, "Enroll for free").click();
    await link(student, "View your enrollment").waitFor();

    await button(operator, `Archive ${freeTitle}`).click();
    await button(operator, `Publish ${freeTitle}`).waitFor();
    assert.equal((await visitor.request.get(`${origin}/api/v1/english-language/${course}`)).status(), 404);
    assert.equal((await student.request.get(`${origin}/api/v1/courses/${course}/lessons`)).status(), 200);
    await dashboardLink(student, "Course catalog").click();
    await link(student, paidTitle).click();
    await student.getByRole("heading", { name: paidTitle, exact: true, level: 1 }).waitFor();
    const paidCourse = new URL(student.url()).pathname.split("/").at(-1);
    const lessonsUrl = `${origin}/api/v1/courses/${paidCourse}/lessons`;
    await button(student, "Enroll in course").click();
    await button(student, "Continue to payment").waitFor();
    await dashboardLink(student, "My learning").click();
    assert.equal((await student.request.get(lessonsUrl)).status(), 404);
    await button(student, "Cancel request").click();
    await student.getByText("Cancelled · ₹2,000", { exact: true }).waitFor();
    await dashboardLink(student, "Course catalog").click();
    await link(student, paidTitle).click();
    await button(student, "Enroll in course").click();
    await button(student, "Continue to payment").click();
    await heading(student, "Course payment").waitFor();
    await student.getByText("Payment pending · Test mode", { exact: true }).waitFor();
    const orderId = new URL(student.url()).pathname.split("/").at(-1);
    const orderUrl = `${origin}/api/v1/course-orders/${orderId}`;
    const order = (await (await student.request.get(orderUrl)).json()).data;
    assert.deepEqual(order.pricing, { courseId: paidCourse, title: paidTitle, currency: "INR", totalPaise: 200_000 });
    assert.equal((await operator.request.get(orderUrl)).status(), 404);
    assert.equal((await student.request.get(`${origin}/api/v1/orders/${orderId}`)).status(), 404);

    const csrf = (await (await student.request.get(`${origin}/api/v1/auth/csrf`)).json()).data.token;
    const headers = { Origin: origin, "X-CSRF-Token": csrf };
    const createOrder = (data) => student.request.post(`${origin}/api/v1/course-orders`, { headers, data });
    assert.equal((await createOrder({ enrollmentId: order.enrollmentId, totalPaise: 1 })).status(), 400);
    const retries = await Promise.all([createOrder({ enrollmentId: order.enrollmentId }), createOrder({ enrollmentId: order.enrollmentId })]);
    for (const response of retries) {
      assert.equal(response.status(), 200);
      assert.equal((await response.json()).data.id, orderId);
    }
    const cancel = await student.request.post(`${origin}/api/v1/enrollments/${order.enrollmentId}/cancel`, { headers, data: {} });
    assert.equal(cancel.status(), 409);

    await button(student, "Pay with Razorpay").click();
    await student.getByRole("dialog", { name: "Simulated Razorpay Checkout" }).waitFor();
    const gatewayId = await student.evaluate(() => window.qaCheckout.order_id);
    assert.equal(gateway.orders.get(gatewayId).amount, 200_000);

    async function confirm(payment) {
      await student.evaluate((proof) => { window.qaConfirmation = proof; }, gateway.checkoutConfirmation(payment));
      const verified = student.waitForResponse((response) => response.url().endsWith("/payment/verify"));
      await button(student, "Return payment confirmation").click();
      assert.equal((await verified).status(), 200);
      await student.getByText("Waiting for Razorpay to confirm payment.").waitFor();
    }

    const failed = gateway.authorize(gatewayId);
    await confirm(failed);
    failed.status = "failed";
    await gateway.webhook(origin, "qa-course-failed", "payment.failed", { payment: { entity: failed } });
    await student.getByText("Payment failed · Test mode", { exact: true }).waitFor();
    await button(student, "Pay with Razorpay").click();
    await student.getByRole("dialog", { name: "Simulated Razorpay Checkout" }).waitFor();
    assert.equal(await student.evaluate(() => window.qaCheckout.order_id), gatewayId);
    const paid = gateway.authorize(gatewayId);
    const gatewayOrder = gateway.capture(paid);
    await confirm(paid);
    assert.equal((await student.request.get(lessonsUrl)).status(), 404);
    await gateway.webhook(origin, "qa-wrong-price", "payment.captured", { payment: { entity: { ...paid, amount: 100 } } });
    assert.equal((await student.request.get(lessonsUrl)).status(), 404);

    const entities = { payment: { entity: paid }, order: { entity: gatewayOrder } };
    await Promise.all([
      gateway.webhook(origin, "qa-course-paid", "order.paid", entities),
      gateway.webhook(origin, "qa-course-paid", "order.paid", entities),
    ]);
    await heading(student, "Course receipt").waitFor();
    assert.equal(gateway.orders.size, 1);
    await link(student, "Open lessons").click();
    await student.getByText("Write a brief business introduction.", { exact: true }).waitFor();
    await button(student, "Mark as complete").click();
    await student.getByText("1 of 1 lessons completed · Course complete", { exact: true }).waitFor();
    await gateway.webhook(origin, "qa-course-capture-late", "payment.captured", { payment: { entity: paid } });
    const history = (await (await student.request.get(`${origin}/api/v1/me/learning/${order.enrollmentId}`)).json()).data;
    assert.deepEqual([history.status, history.completedLessons, history.paymentOrderId], ["completed", 1, orderId]);
    assert.match(history.certificateCode, /^[a-f0-9]{32}$/);
    const verificationUrl = `${origin}/api/v1/certificates/verify/${history.certificateCode}`;
    const verify = async () => (await (await visitor.request.get(verificationUrl)).json()).data;
    assert.deepEqual((({ status, test }) => ({ status, test }))(await verify()), { status: "valid", test: true });
    const memberships = (await (await student.request.get(`${origin}/api/v1/me/memberships`)).json()).data;
    assert.deepEqual(memberships, []);
    const [businessOrder] = await sql`SELECT count(*)::int AS count FROM orders WHERE enrollment_id = ${order.enrollmentId}`;
    assert.equal(businessOrder.count, 1);

    paid.amount_refunded = 25_000;
    const partial = { id: "rfnd_partialcourse", payment_id: paid.id, amount: 25_000, currency: "INR", status: "processed" };
    await gateway.webhook(origin, "qa-course-partial-refund", "refund.processed", { payment: { entity: paid }, refund: { entity: partial } });
    assert.equal((await student.request.get(lessonsUrl)).status(), 200);
    assert.equal((await verify()).status, "valid");
    paid.amount_refunded = paid.amount;
    paid.status = "refunded";
    const refund = { id: "rfnd_courses", payment_id: paid.id, amount: paid.amount - partial.amount, currency: "INR", status: "processed" };
    await gateway.webhook(origin, "qa-course-refunded", "refund.processed", { payment: { entity: paid }, refund: { entity: refund } });
    assert.equal((await student.request.get(lessonsUrl)).status(), 404);
    assert.deepEqual(await verify(), { code: history.certificateCode, status: "revoked", test: true });
    assert.equal((await student.request.get(`${origin}/api/v1/enrollments/${order.enrollmentId}/certificate/pdf`)).status(), 404);
    await student.goto(`${origin}/learning/orders/${orderId}`);
    await student.getByText("Refunded · Test mode", { exact: true }).waitFor();
    assert.equal(await link(student, "Open lessons").count(), 0);
  } finally {
    await browser.close();
  }
});
