import assert from "node:assert/strict";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { Secret, TOTP } from "otpauth";
import { chromium } from "playwright";
import { bootstrapSuperAdmin } from "../../apps/api/dist/modules/auth/roles.js";
import { newId } from "../../apps/api/dist/db/database.js";
import { checkAccessibility } from "./accessibility.mjs";
import { interceptCheckout } from "./razorpay-simulator.mjs";
import { setup, until } from "./phase-one-fixture.mjs";
import { checkWorkspaceNavigation } from "./workspace-navigation.mjs";

const password = "A synthetic QA password 2026";
const button = (page, name) => page.getByRole("button", { name, exact: true });
const link = (page, name) => page.getByRole("link", { name, exact: true });
const heading = (page, name) => page.getByRole("heading", { name, exact: true });

async function register(page, fixture, email, name) {
  await page.goto(fixture.origin);
  await page.getByRole("banner").getByRole("link", { name: "Create an account", exact: true }).click();
  await page.getByLabel("Email address").fill(email);
  await button(page, "Send verification link").click();
  await page.goto(await fixture.verificationLink(email));
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await button(page, "Verify and create account").click();
  await page.getByText("Your account is ready. You can sign in now.").waitFor();
}

async function login(page, origin, email, accountPassword = password) {
  await page.goto(`${origin}/login`);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(accountPassword);
  await page.getByLabel("Password", { exact: true }).press("Enter");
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

async function confirmPayment(page, gateway, payment) {
  await page.evaluate((proof) => { window.qaConfirmation = proof; }, gateway.checkoutConfirmation(payment));
  const verified = page.waitForResponse((response) => response.url().endsWith("/payment/verify"));
  await button(page, "Return payment confirmation").click();
  assert.equal((await verified).status(), 200);
  await page.getByText("Waiting for Razorpay to confirm payment.").waitFor();
}

test("Super Admin MFA, student support, and account security work across browser sessions", { timeout: 120_000 }, async (t) => {
  const fixture = await setup(t);
  const { origin } = fixture;
  const browser = await chromium.launch({ executablePath: process.env.TIG_E2E_BROWSER_EXECUTABLE });
  try {
    const student = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
    const admin = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
    for (const page of [student, admin]) page.setDefaultTimeout(10_000);
    await register(student, fixture, "ticket.student@example.test", "Support Student");
    await login(student, origin, "ticket.student@example.test");
    await heading(student, "Membership exam").waitFor();
    await student.goto(`${origin}/dashboard/support`);
    await student.getByLabel("Subject").fill("Question about a class");
    await student.getByLabel("Category").selectOption("learning");
    await student.getByLabel("Message").fill("Where can I find my class schedule?");
    await button(student, "Submit ticket").click();
    await heading(student, "Question about a class").waitFor();
    const ticketId = new URL(student.url()).pathname.split("/").at(-1);
    await checkAccessibility(student, "Student support conversation");

    const operatorEmail = "ticket.operator@example.test";
    await register(admin, fixture, operatorEmail, "Support Operator");
    await bootstrapSuperAdmin(operatorEmail, { enrollAtLogin: true });
    await login(admin, origin, operatorEmail);
    await admin.waitForURL("**/mfa/setup");
    await admin.getByRole("img", { name: /scan this QR code/i }).waitFor();
    assert.equal(await admin.getByRole("img", { name: /scan this QR code/i }).evaluate((image) => image.complete && image.naturalWidth > 0), true);
    await checkAccessibility(admin, "Super Admin authenticator setup");
    const secret = (await admin.locator("main code").textContent()).trim();
    await admin.getByLabel("Authenticator code").fill(new TOTP({ secret: Secret.fromBase32(secret) }).generate());
    await button(admin, "Verify and enable authenticator").click();
    await heading(admin, "Save your recovery codes").waitFor();
    assert.equal(await admin.locator("main code").count(), 8);
    await admin.getByRole("checkbox", { name: "I saved my recovery codes" }).check();
    await link(admin, "Open Super Admin dashboard").click();
    await admin.waitForURL("**/admin/super-admin");
    await link(admin, "Support queue").click();
    await link(admin, "Question about a class").click();
    await admin.getByLabel("Internal note").check();
    await admin.getByLabel("Private note").fill("Internal handoff for the class team");
    await button(admin, "Save note").click();
    await admin.getByText("Internal handoff for the class team").waitFor();
    await admin.getByLabel("Internal note").uncheck();
    await admin.getByLabel("Reply", { exact: true }).fill("Your schedule is in the Classes workspace.");
    await button(admin, "Send reply").click();
    await admin.getByText("Your schedule is in the Classes workspace.").waitFor();

    await student.goto(`${origin}/dashboard/notifications`);
    await student.getByText("1 unread").waitFor();
    await button(student, "Mark as read").click();
    await student.getByText("0 unread").waitFor();
    await student.getByText("Notification preferences", { exact: true }).click();
    await student.getByLabel("Support ticket updates").uncheck();
    await button(student, "Save preferences").click();
    await student.getByText("Notification preferences saved.", { exact: true }).waitFor();
    await button(admin, "Resolve ticket").click();
    await button(admin, "Reopen ticket").waitFor();
    await student.reload();
    await student.getByText("0 unread").waitFor();
    assert.equal(await student.getByText("Support replied to your ticket", { exact: true }).count(), 1);
    assert.equal(await student.getByText("Support resolved your ticket", { exact: true }).count(), 0);
    await link(student, "View ticket").click();
    await student.waitForURL(`**/dashboard/support/${ticketId}`);
    await student.getByText("Your schedule is in the Classes workspace.").waitFor();
    assert.equal(await student.getByText("Internal handoff for the class team").count(), 0);

    const secondSession = await browser.newPage();
    secondSession.setDefaultTimeout(10_000);
    await login(secondSession, origin, "ticket.student@example.test");
    await heading(secondSession, "Membership exam").waitFor();
    await student.goto(`${origin}/dashboard/settings`);
    await heading(student, "Active sessions").waitFor();
    await button(student, "Revoke session").click();
    await student.getByText("Session revoked.").waitFor();
    await readApi(secondSession, origin, "/me", 401);

    await student.getByLabel("Existing password").fill(password);
    await student.getByLabel("New password").fill("Another synthetic QA password");
    await button(student, "Update password").click();
    await student.waitForURL("**/login");

    await link(student, "Forgot password?").click();
    await student.getByLabel("Email address").fill("ticket.student@example.test");
    await button(student, "Send reset link").click();
    await student.goto(await fixture.passwordResetLink("ticket.student@example.test"));
    const resetPassword = "A third synthetic QA password";
    await student.getByLabel("Password", { exact: true }).fill(resetPassword);
    await button(student, "Reset password").click();
    await student.getByText("Your password is updated. Sign in with the new password.").waitFor();
    await login(student, origin, "ticket.student@example.test", resetPassword);
    await heading(student, "Membership exam").waitFor();
  } finally {
    await browser.close();
  }
});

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

    await register(member, fixture, email, "Phase One Member");
    await login(member, origin, email);
    await heading(member, "Membership exam").waitFor();
    assert.deepEqual(await readApi(member, origin, "/me/onboarding"), { step: "exam" });
    await readApi(member, origin, "/me/dashboard", 403);
    await member.goto(`${origin}/resumes`);
    await member.waitForURL("**/membership/exam");
    await readApi(member, origin, "/admin/reports", 403);
    await member.goto(`${origin}/admin/super-admin`);
    await heading(member, "Access denied").waitFor();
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

    const failed = gateway.authorize(gatewayOrderId);
    await confirmPayment(member, gateway, failed);
    assert.deepEqual(await readApi(member, origin, "/me/memberships"), []);
    failed.status = "failed";
    await gateway.webhook(origin, "qa-failed", "payment.failed", { payment: { entity: failed } });
    await member.getByText("Payment failed · Test mode", { exact: true }).waitFor();
    await button(member, "Pay with Razorpay").click();
    await member.getByRole("dialog", { name: "Simulated Razorpay Checkout" }).waitFor();
    const successful = gateway.authorize(gatewayOrderId);
    await confirmPayment(member, gateway, successful);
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
    const classId = newId();
    const teacherId = newId();
    const assessmentId = newId();
    const [{ _id: studentId }] = await sql`SELECT _id FROM users WHERE email = ${email}`;
    await sql`INSERT INTO users (_id, email, name, status, roles, created_at)
      VALUES (${teacherId}, 'dashboard.teacher@example.test', 'Dashboard Teacher', 'active', ARRAY['teacher'], now() - interval '1 year')`;
    await sql`INSERT INTO teaching_classes (_id, title, teacher_id) VALUES (${classId}, 'Dashboard mathematics', ${teacherId})`;
    await sql`INSERT INTO teaching_roster (class_id, student_id) VALUES (${classId}, ${studentId})`;
    await sql`INSERT INTO teaching_assessments (_id, class_id, title, instructions, max_points, due_on) VALUES
      (${newId()}, ${classId}, 'Later practice', 'Review the lesson.', 10, current_date + 4),
      (${newId()}, ${classId}, 'Earlier practice', 'Review the lesson.', 10, current_date + 2),
      (${assessmentId}, ${classId}, 'Marked practice', 'Review the lesson.', 10, current_date - 2)`;
    await sql`INSERT INTO teaching_marks (assessment_id, class_id, student_id, points)
      VALUES (${assessmentId}, ${classId}, ${studentId}, 9)`;
    await link(member, "Open member dashboard").click();
    await heading(member, "Student dashboard").waitFor();
    const studentHome = member.getByRole("main");
    await studentHome.getByText("Phase One Member", { exact: true }).waitFor();
    await studentHome.getByText("Phase One QA resume", { exact: true }).waitFor();
    await studentHome.getByText(/^Active membership · Test mode/).waitFor();
    assert.deepEqual(await studentHome.getByRole("region", { name: "Upcoming assessments" }).getByRole("link")
      .allTextContents(), ["My classes", "Earlier practice", "Later practice"]);
    await studentHome.getByText("9 of 10 points", { exact: true }).waitFor();
    await checkWorkspaceNavigation(member, "Student", "Overview");
    await member.setViewportSize({ width: 390, height: 844 });
    await button(member, "Student menu").click();
    const studentNav = member.getByRole("navigation", { name: "Student navigation" });
    await link(studentNav, "Results").click();
    await member.getByRole("dialog", { name: "Student menu" }).waitFor({ state: "hidden" });
    await heading(member, "Assessment results").waitFor();
    await button(member, "Student menu").click();
    assert.equal(await link(studentNav, "Results").getAttribute("aria-current"), "page");
    await member.keyboard.press("Escape");
    await member.getByRole("heading", { level: 2, name: "Recent course assessments" }).waitFor();
    await member.getByRole("heading", { level: 2, name: "Recent class assessments" }).waitFor();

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
    await checkWorkspaceNavigation(operator, "Super Admin", "Super Admin dashboard");
    assert.equal(await link(operator, "Administration").getAttribute("aria-current"), null);
    await link(operator, "Roles and audit").waitFor();
    await button(operator, "Pause School exam intake").click();
    const pauseDialog = operator.getByRole("dialog", { name: "Pause School exam intake?" });
    await pauseDialog.getByText(/Existing attempts can continue/).waitFor();
    await button(pauseDialog, "Cancel").click();
    await button(operator, "Pause School exam intake").waitFor();
    const intakePath = "**/api/v1/admin/super-admin/exam-intake/school";
    await operator.route(intakePath, (route) => route.fulfill({
      status: 503,
      json: { error: { code: "DASHBOARD_UNAVAILABLE", message: "Exam intake is temporarily unavailable." } },
    }), { times: 1 });
    await button(operator, "Pause School exam intake").click();
    await button(pauseDialog, "Confirm pause").click();
    await operator.getByRole("alert").getByText("Exam intake is temporarily unavailable.").waitFor();
    await button(operator, "Pause School exam intake").click();
    await button(pauseDialog, "Confirm pause").click();
    await operator.getByText("School exam intake paused.", { exact: true }).waitFor();
    await button(operator, "Pause College exam intake").waitFor();
    await button(operator, "Pause College exam intake").click();
    await button(operator.getByRole("dialog", { name: "Pause College exam intake?" }), "Confirm pause").click();
    await operator.getByText("College exam intake paused.", { exact: true }).waitFor();
    await button(operator, "Open School exam intake").click();
    await button(operator.getByRole("dialog", { name: "Open School exam intake?" }), "Confirm open").click();
    await operator.getByText("School exam intake opened.", { exact: true }).waitFor();
    await button(operator, "Open College exam intake").click();
    await button(operator.getByRole("dialog", { name: "Open College exam intake?" }), "Confirm open").click();
    await operator.getByText("College exam intake opened.", { exact: true }).waitFor();
    await operator.getByText("Recent intake changes", { exact: true }).click();
    await operator.getByText(/School paused · QA Operator/).waitFor();
    await checkAccessibility(operator, "Super Admin dashboard");
    await link(operator, "Platform reporting").click();
    await heading(operator, "Platform reporting").waitFor();
    await operator.getByRole("heading", { name: "Checkout totals", exact: true }).waitFor();
    await operator.getByRole("row", { name: /^Membership/ }).getByText("₹1,250", { exact: true }).first().waitFor();
    await operator.setViewportSize({ width: 390, height: 844 });
    assert.ok(await operator.evaluate(() => document.documentElement.scrollWidth) <= 390);
    await checkAccessibility(operator, "Mobile platform reporting");
    await operator.setViewportSize({ width: 1280, height: 900 });
    await checkAccessibility(operator, "Platform reporting");
    const exported = operator.waitForEvent("download");
    await button(operator, "Download service CSV").click();
    const csv = await exported;
    assert.match(csv.suggestedFilename(), /^checkout-services-test-/);
    const csvChunks = [];
    for await (const chunk of await csv.createReadStream()) csvChunks.push(chunk);
    assert.match(Buffer.concat(csvChunks).toString("utf8"), /,Membership,1,1,125000,0,125000/);
    const dailyExport = operator.waitForEvent("download");
    await button(operator, "Download daily CSV").click();
    const dailyCsv = await dailyExport;
    assert.match(dailyCsv.suggestedFilename(), /^checkout-daily-test-/);
    const dailyChunks = [];
    for await (const chunk of await dailyCsv.createReadStream()) dailyChunks.push(chunk);
    assert.match(Buffer.concat(dailyChunks).toString("utf8"), /,1,1,125000,0,125000/);
    await operator.getByLabel("Payment mode").selectOption("live");
    await button(operator, "Apply filters").click();
    await operator.getByText(/Live payments$/).waitFor();
    await link(operator, "Super Admin dashboard").click();
    await link(operator, "Content management").click();
    await heading(operator, "Content management").waitFor();
    const publicContent = "/content/homepage-announcements";
    const managedContent = "/admin/super-admin/content/announcements";
    const draftForm = operator.locator("form").filter({ has: operator.getByRole("heading", { name: "New homepage announcement" }) });
    await draftForm.getByLabel("Announcement title").fill("December learning updates");
    await draftForm.getByLabel("Announcement message").fill("Published session information will go here.");
    await button(draftForm, "Create draft").click();
    await operator.getByText("Announcement draft created.", { exact: true }).waitFor();
    const card = operator.getByRole("region", { name: "December learning updates" });
    assert.deepEqual(await readApi(member, origin, publicContent), []);
    await readApi(member, origin, managedContent, 403);
    await button(card, "Publish announcement").click();
    await button(operator.getByRole("dialog", { name: "Publish announcement?" }), "Confirm publish").click();
    await operator.getByText("Announcement published.", { exact: true }).waitFor();
    const visitor = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
    visitor.setDefaultTimeout(10_000);
    await visitor.goto(origin);
    await heading(visitor, "December learning updates").waitFor();
    await visitor.getByText("Published session information will go here.", { exact: true }).waitFor();
    await checkAccessibility(visitor, "Homepage with a published announcement");
    await card.getByLabel("Announcement message").fill("New information for our learners.");
    await button(card, "Save draft").click();
    await operator.getByText("Draft saved.", { exact: true }).waitFor();
    assert.equal((await readApi(visitor, origin, publicContent))[0].body, "Published session information will go here.");
    await button(card, "Publish changes").click();
    await button(operator.getByRole("dialog", { name: "Publish announcement?" }), "Confirm publish").click();
    await operator.getByText("Announcement published.", { exact: true }).waitFor();
    await visitor.reload();
    await visitor.getByText("New information for our learners.", { exact: true }).waitFor();
    await button(card, "Unpublish").click();
    await button(operator.getByRole("dialog", { name: "Unpublish announcement?" }), "Confirm unpublish").click();
    await operator.getByText("Announcement unpublished.", { exact: true }).waitFor();
    assert.deepEqual(await readApi(visitor, origin, publicContent), []);
    await visitor.close();
    await link(operator, "Super Admin dashboard").click();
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

    for (const path of ["/admin/super-admin/reporting", "/admin/super-admin/content", "/admin/roles"]) {
      await member.goto(`${origin}${path}`);
      await heading(member, "Access denied").waitFor();
      assert.equal(await member.getByRole("navigation", { name: "Super Admin navigation" }).count(), 0);
    }

    await operator.goto(`${origin}/admin/roles`);
    await operator.getByLabel("Find an account by email").fill(email);
    await button(operator, "Find account").click();
    const teacherRole = operator.getByRole("checkbox", { name: "Teacher", exact: true });
    await teacherRole.check();
    await button(operator, "Save roles").click();
    const roleDialog = operator.getByRole("dialog", { name: "Save role changes?" });
    await roleDialog.getByText(email, { exact: false }).waitFor();
    await button(roleDialog, "Confirm role changes").click();
    await operator.getByText("Roles saved.", { exact: false }).waitFor();
    await operator.getByText("After Student / customer, Teacher", { exact: true }).waitFor();
    await teacherRole.uncheck();
    await button(operator, "Save roles").click();
    await roleDialog.getByText("Revoke Teacher", { exact: true }).waitFor();
    await button(roleDialog, "Confirm role changes").click();
    await operator.getByText("Before Student / customer, Teacher", { exact: true }).waitFor();
    await checkAccessibility(operator, "Roles and audit");
    assert.deepEqual(pageErrors, []);
  } finally {
    await browser.close();
  }
});

test("College membership requires exam submission, captured payment, and a saved resume before dashboard access", { timeout: 120_000 }, async (t) => {
  const fixture = await setup(t);
  const { origin, exams, gateway } = fixture;
  const browser = await chromium.launch({ executablePath: process.env.TIG_E2E_BROWSER_EXECUTABLE });
  try {
    const member = await browser.newPage({ reducedMotion: "reduce" });
    member.setDefaultTimeout(10_000);
    await interceptCheckout(member);
    const email = "college-member@example.test";
    const name = "College QA Member";
    const resumeTitle = "College membership QA resume";

    await register(member, fixture, email, name);
    await login(member, origin, email);
    await member.waitForURL("**/membership/exam");
    assert.deepEqual(await readApi(member, origin, "/me/onboarding"), { step: "exam" });
    await readApi(member, origin, "/me/dashboard", 403);

    const attemptId = await exam(member, origin, "college");
    const { questions } = exams.find(({ category }) => category === "college");
    for (const [index, question] of questions.entries()) {
      // A score of 90% earns a 40% discount on the College semester price.
      const option = question.options.find(({ id }) => index < 45 ? id === question.correctOptionId : id !== question.correctOptionId);
      await member.getByRole("radio", { name: option.text, exact: true }).click();
      await member.getByText(`${index + 1} of 50 answered`, { exact: true }).waitFor();
      if (index < questions.length - 1) await button(member, "Next").click();
    }
    await button(member, "Review submission").click();
    await button(member, "Confirm submission").click();
    await heading(member, "College exam result").waitFor();
    const result = await readApi(member, origin, `/attempts/${attemptId}/result`);
    assert.equal(result.correctCount, 45);
    assert.equal(result.scorePercent, 90);
    assert.equal(result.discountPercent, 40);
    assert.equal(result.pricing.category, "college");
    assert.equal(result.pricing.billingPeriod, "semester");
    assert.equal(result.pricing.basePricePaise, 300_000);
    assert.equal(result.pricing.totalPaise, 180_000);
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
    assert.equal(gateway.orders.get(gatewayOrderId).amount, 180_000);
    const payment = gateway.authorize(gatewayOrderId);
    await confirmPayment(member, gateway, payment);
    assert.deepEqual(await readApi(member, origin, "/me/memberships"), []);
    await readApi(member, origin, "/me/dashboard", 403);

    const paid = gateway.capture(payment);
    await gateway.webhook(origin, "qa-college-paid", "order.paid", { payment: { entity: payment }, order: { entity: paid } });
    await heading(member, "Membership receipt").waitFor();
    assert.deepEqual(await readApi(member, origin, "/me/onboarding"), { step: "resume" });
    await member.goto(`${origin}/dashboard`);
    await member.waitForURL("**/resumes");
    await button(member, "New resume").click();
    await heading(member, "Edit resume").waitFor();
    await member.getByText("Save your resume to continue to the member dashboard.", { exact: true }).waitFor();
    await readApi(member, origin, "/me/dashboard", 403);
    await member.getByLabel("Resume title").fill(resumeTitle);
    await member.getByLabel("Professional summary").fill("A saved resume for College membership onboarding.");
    await button(member, "Save changes").click();
    await member.getByText("Resume saved.", { exact: true }).waitFor();
    assert.deepEqual(await readApi(member, origin, "/me/onboarding"), { step: "dashboard" });

    await link(member, "Open member dashboard").click();
    await heading(member, "Student dashboard").waitFor();
    const studentHome = member.getByRole("main");
    await studentHome.getByText(name, { exact: true }).waitFor();
    await studentHome.getByText(resumeTitle, { exact: true }).waitFor();
    const studentNav = member.getByRole("navigation", { name: "Student navigation" });
    await link(studentNav, "Membership").click();
    await heading(member, "Membership and exams").waitFor();
    await member.getByRole("heading", { level: 3, name: "College membership", exact: true }).waitFor();
    await member.getByText("Active membership · Test mode", { exact: true }).waitFor();
    const dashboard = await readApi(member, origin, "/me/dashboard");
    assert.equal(dashboard.memberships.length, 1);
    const [membership] = dashboard.memberships;
    assert.equal(membership.orderId, orderId);
    assert.equal(membership.status, "active");
    assert.equal(membership.pricing.category, "college");
    assert.equal(membership.pricing.totalPaise, 180_000);

    await link(studentNav, "Resume Builder").click();
    await button(member, `Duplicate ${resumeTitle}`).click();
    await heading(member, "Edit resume").waitFor();
    assert.equal(await member.getByLabel("Resume title").inputValue(), `Copy of ${resumeTitle}`);
    const accountMenu = member.getByRole("navigation", { name: "Student account" });
    await accountMenu.locator("summary").getByText(name, { exact: true }).click();
    await link(accountMenu, "Settings").click();
    await heading(member, "My account").waitFor();
    await accountMenu.locator("summary").click();
    await button(accountMenu, "Sign out").click();
    await member.waitForURL("**/login");
    await readApi(member, origin, "/me/dashboard", 401);
  } finally {
    await browser.close();
  }
});
