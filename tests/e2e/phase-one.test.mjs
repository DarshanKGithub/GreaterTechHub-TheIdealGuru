import assert from "node:assert/strict";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";
import { checkAccessibility } from "./accessibility.mjs";
import { interceptCheckout } from "./razorpay-simulator.mjs";
import { setup, until } from "./phase-one-fixture.mjs";

const password = "A synthetic QA password 2026";
const button = (page, name) => page.getByRole("button", { name, exact: true });
const link = (page, name) => page.getByRole("link", { name, exact: true });
const heading = (page, name) => page.getByRole("heading", { name, exact: true });

async function login(page, origin, email) {
  await page.goto(`${origin}/login`);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByLabel("Password").press("Enter");
}

async function exam(page, origin, category) {
  await page.goto(`${origin}/membership/exam`);
  await button(page, `Choose ${category}`).click();
  await button(page, "Start timed exam").click();
  await page.getByRole("timer").waitFor();
  return new URL(page.url()).pathname.split("/").at(-1);
}

async function readApi(page, origin, path, status = 200) {
  const response = await page.request.get(`${origin}/api/v1${path}`);
  assert.equal(response.status(), status);
  return (await response.json()).data;
}


test("Phase 1 member and administrator journeys on PostgreSQL with simulated Razorpay", { timeout: 120_000 }, async (t) => {
  const fixture = await setup(t);
  const { origin, sql, gateway } = fixture;
  const browser = await chromium.launch({ executablePath: process.env.TIG_E2E_BROWSER_EXECUTABLE });
  try {
    const member = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
    const operator = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
    const pageErrors = [];
    for (const page of [member, operator]) {
      page.setDefaultTimeout(10_000);
      page.on("pageerror", (error) => pageErrors.push(error.message));
    }
    await interceptCheckout(member);
    const email = "member@example.test";

    await member.goto(origin);
    await link(member, "Create an account").click();
    await member.getByLabel("Email address").fill(email);
    await button(member, "Send verification link").click();
    await member.goto(await fixture.verificationLink(email));
    await member.getByLabel("Name", { exact: true }).fill("Phase One Member");
    await member.getByLabel("Password").fill(password);
    await button(member, "Verify and create account").click();
    await member.getByText("Your account is ready. You can sign in now.").waitFor();
    await login(member, origin, email);
    await heading(member, "Membership exam").waitFor();
    assert.deepEqual(await readApi(member, origin, "/me/onboarding"), { step: "exam" });
    await readApi(member, origin, "/me/dashboard", 403);
    await member.goto(`${origin}/resumes`);
    await member.waitForURL("**/membership/exam");
    await readApi(member, origin, "/admin/reports", 403);
    await member.goto(`${origin}/admin/super-admin`);
    await member.getByText("Your role does not allow this action.", { exact: true }).waitFor();
    assert.equal(await member.getByLabel("Payment mode").count(), 0);
    await member.goto(`${origin}/admin`);
    await member.getByRole("alert").filter({ hasText: "Your role does not allow this action." }).waitFor();
    assert.equal(await member.getByLabel("Payment mode").count(), 0);

    const attemptId = await exam(member, origin, "school");
    await login(member, origin, email);
    await member.waitForURL(`**/membership/exam/${attemptId}`);
    await checkAccessibility(member, "Timed exam");
    const initial = await readApi(member, origin, `/attempts/${attemptId}`);
    assert.equal(initial.questions.length, 50);
    assert.ok(initial.questions.every((question) => !Object.hasOwn(question, "correctOptionId")));
    const questions = fixture.exams.find((item) => item.category === "school").questions;
    await member.route("**/answers", async (route) => { await delay(450); await route.continue(); }, { times: 1 });
    for (let index = 0; index < questions.length; index++) {
      const question = questions[index];
      const option = question.options.find(({ id }) => index < 48 ? id === question.correctOptionId : id !== question.correctOptionId);
      await member.getByRole("radio", { name: option.text, exact: true }).click();
      if (index === 0) await member.getByText("Saving answer…", { exact: true }).waitFor();
      await member.getByText(`${index + 1} of 50 answered`, { exact: true }).waitFor();
      if (index === 0) {
        await member.reload();
        await member.getByText("1 of 50 answered", { exact: true }).waitFor();
        const resumed = await readApi(member, origin, `/attempts/${attemptId}`);
        assert.equal(resumed.expiresAt, initial.expiresAt);
        assert.equal(resumed.answers[0].optionId, option.id);
      }
      if (index < questions.length - 1) await button(member, "Next").click();
    }
    await button(member, "Review submission").click();
    await button(member, "Confirm submission").click();
    await heading(member, "School exam result").waitFor();
    const result = await readApi(member, origin, `/attempts/${attemptId}/result`);
    assert.deepEqual([result.correctCount, result.scorePercent, result.discountPercent, result.pricing.totalPaise], [48, 96, 50, 125_000]);
    assert.deepEqual(await readApi(member, origin, "/me/onboarding"), { step: "payment", attemptId });
    await link(member, "Continue to checkout").click();
    await button(member, "Continue to payment").click();
    await heading(member, "Membership payment").waitFor();
    const orderId = new URL(member.url()).pathname.split("/").at(-1);
    await member.goto(`${origin}/dashboard`);
    await member.waitForURL(`**/membership/orders/${orderId}`);
    await button(member, "Pay with Razorpay").click();
    await member.getByRole("dialog", { name: "Simulated Razorpay Checkout" }).waitFor();
    const gatewayOrderId = await member.evaluate(() => window.qaCheckout.order_id);
    assert.equal(gateway.orders.get(gatewayOrderId).amount, 125_000);
    await button(member, "Close checkout").click();
    await button(member, "Pay with Razorpay").click();
    await member.getByRole("dialog", { name: "Simulated Razorpay Checkout" }).waitFor();
    assert.equal(await member.evaluate(() => window.qaCheckout.order_id), gatewayOrderId);

    async function confirm(payment) {
      await member.evaluate((proof) => { window.qaConfirmation = proof; }, gateway.checkoutConfirmation(payment));
      const verified = member.waitForResponse((response) => response.url().endsWith("/payment/verify"));
      await button(member, "Return payment confirmation").click();
      assert.equal((await verified).status(), 200);
      await member.getByText("Waiting for Razorpay to confirm payment.").waitFor();
    }
    const failed = gateway.authorize(gatewayOrderId);
    await confirm(failed);
    assert.deepEqual(await readApi(member, origin, "/me/memberships"), []);
    failed.status = "failed";
    await gateway.webhook(origin, "qa-failed", "payment.failed", { payment: { entity: failed } });
    await member.getByText("Payment failed · Test mode", { exact: true }).waitFor();
    await button(member, "Pay with Razorpay").click();
    await member.getByRole("dialog", { name: "Simulated Razorpay Checkout" }).waitFor();
    const successful = gateway.authorize(gatewayOrderId);
    await confirm(successful);
    const paid = gateway.capture(successful);
    const eventPayload = { payment: { entity: successful }, order: { entity: paid } };
    await Promise.all([
      gateway.webhook(origin, "qa-paid", "order.paid", eventPayload),
      gateway.webhook(origin, "qa-paid", "order.paid", eventPayload),
    ]);
    await heading(member, "Membership receipt").waitFor();
    assert.equal(gateway.orders.size, 1);
    const memberships = await readApi(member, origin, "/me/memberships");
    assert.equal(memberships.length, 1);
    assert.deepEqual([memberships[0].status, memberships[0].mode, memberships[0].orderId], ["active", "test", orderId]);
    await readApi(member, origin, "/me/dashboard", 403);

    await link(member, "Resume builder").click();
    await button(member, "New resume").click();
    await heading(member, "Edit resume").waitFor();
    const resumeUrl = member.url();
    await readApi(member, origin, "/me/dashboard", 403);
    await login(member, origin, email);
    await member.waitForURL(resumeUrl);
    await member.getByLabel("Resume title").fill("Phase One QA resume");
    await member.getByLabel("Professional summary").fill("An editable resume verified by browser QA.");
    await member.getByLabel("Template").selectOption("modern");
    await button(member, "Preview").click();
    await member.getByRole("article", { name: "Resume preview" }).getByText("An editable resume verified by browser QA.").waitFor();
    await checkAccessibility(member, "Resume preview");
    const downloading = member.waitForEvent("download");
    await button(member, "Download PDF").click();
    const download = await downloading;
    const content = await download.createReadStream();
    let header = Buffer.alloc(0);
    for await (const chunk of content) {
      header = Buffer.concat([header, chunk]);
      if (header.length >= 5) break;
    }
    assert.equal(header.subarray(0, 5).toString(), "%PDF-");
    await link(member, "Open member dashboard").click();
    await heading(member, "Member dashboard").waitFor();
    await heading(member, "Learning overview").waitFor();
    await heading(member, "Recent course assessments").waitFor();
    await member.getByText("Phase One Member", { exact: true }).waitFor();
    assert.equal(await member.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await checkAccessibility(member, "Member dashboard");
    await member.getByText("Phase One QA resume", { exact: true }).waitFor();
    await member.getByText("Active membership · Test mode", { exact: true }).waitFor();

    const expiredId = await exam(member, origin, "college");
    await sql`UPDATE exam_attempts SET expires_at = now() - interval '1 second' WHERE _id = ${expiredId}`;
    await member.reload();
    await member.getByText("Time expired before this attempt was submitted. No exam discount was earned.").waitFor();
    assert.equal(await button(member, "Review submission").count(), 0);

    const adminEmail = "admin@example.test";
    const totp = await fixture.staffAccount(adminEmail, password);
    await login(operator, origin, adminEmail);
    await operator.getByLabel("Authenticator code").fill(totp.generate());
    await button(operator, "Verify and sign in").click();
    await link(operator, "Super Admin dashboard").click();
    await heading(operator, "Super Admin dashboard").waitFor();
    await heading(operator, "Payment totals").waitFor();
    await link(operator, "Roles and audit").waitFor();
    await button(operator, "Pause School exam intake").click();
    await operator.getByText("School exam intake paused.", { exact: true }).waitFor();
    await button(operator, "Open School exam intake").click();
    await operator.getByText("School exam intake opened.", { exact: true }).waitFor();
    await operator.getByText("Recent intake changes", { exact: true }).click();
    await operator.getByText(/School paused · QA Operator/).waitFor();
    await checkAccessibility(operator, "Super Admin dashboard");
    await link(operator, "Administration").click();
    await heading(operator, "Admin dashboard").waitFor();
    await heading(operator, "Payment totals").waitFor();
    await checkAccessibility(operator, "Admin dashboard");
    const report = await readApi(operator, origin, "/admin/reports?mode=test&days=30");
    assert.equal(report.payments.grossPaise, 125_000);
    assert.equal(report.activeMemberships, 1);
    assert.deepEqual(report.funnel, { registered: 2, startedExam: 1, paid: 1 });
    await operator.getByLabel("Payment mode").selectOption("live");
    await operator.getByLabel("Reporting period").selectOption("90");
    await operator.getByRole("heading", { name: "No orders in this mode and period", exact: true }).waitFor();
    await link(operator, "Users").click();
    await operator.getByLabel("Exact email address").fill(email);
    await button(operator, "Search users").click();
    await until(async () => (await operator.locator("tbody tr").count()) === 1, "the filtered user directory");
    await operator.getByText(email, { exact: true }).waitFor();
    await link(operator, "Admin dashboard").click();
    await link(operator, "Roles and audit").click();
    await heading(operator, "Roles and audit").waitFor();
    await operator.getByText("Database operator", { exact: false }).waitFor();

    await member.goto(`${origin}/membership/orders/${orderId}`);
    await button(member, "Request refund").click();
    await member.locator("textarea[name=reason]").fill("Synthetic QA refund review");
    await button(member, "Submit request").click();
    await member.getByText("Your refund request is pending review.").waitFor();
    await operator.goto(`${origin}/finance/payment-review`);
    await operator.getByText("Refund reason · Synthetic QA refund review", { exact: true }).waitFor();
    assert.deepEqual(pageErrors, []);
  } finally {
    await browser.close();
  }
});
