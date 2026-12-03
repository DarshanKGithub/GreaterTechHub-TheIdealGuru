import assert from "node:assert/strict";
import { checkAccessibility } from "./accessibility.mjs";
import test from "node:test";
import { chromium } from "playwright";
import { setup } from "./phase-one-fixture.mjs";
import { interceptCheckout } from "./razorpay-simulator.mjs";

const password = "Synthetic Talent Hunt QA password";
const button = (page, name) => page.getByRole("button", { name, exact: true });
const link = (page, name) => page.getByRole("link", { name, exact: true });
const heading = (page, name) => page.getByRole("heading", { name, exact: true, level: 1 });

async function login(page, origin, email) {
  await page.goto(`${origin}/login`);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await button(page, "Sign in").click();
}

test("Talent Hunt checks eligibility and payment, runs one timed exam, and ranks academic categories for prizes", { timeout: 120_000 }, async (t) => {
  const fixture = await setup(t);
  const { origin, sql, gateway } = fixture;
  const api = `${origin}/api/v1`;
  const browser = await chromium.launch({ executablePath: process.env.TIG_E2E_BROWSER_EXECUTABLE });
  try {
    const admin = await browser.newPage({ timezoneId: "UTC", reducedMotion: "reduce" });
    const student = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
    const tiedStudent = await browser.newPage({ reducedMotion: "reduce" });
    const lateStudent = await browser.newPage({ reducedMotion: "reduce" });
    const undergraduate = await browser.newPage({ reducedMotion: "reduce" });
    const otherClassEntrant = await browser.newPage({ reducedMotion: "reduce" });
    for (const page of [admin, student, tiedStudent, lateStudent, undergraduate, otherClassEntrant]) page.setDefaultTimeout(10_000);
    await interceptCheckout(student);
    const adminEmail = "talent-admin@example.test";
    const title = "Pune District Talent Hunt";
    const totp = await fixture.staffAccount(adminEmail, password);
    await login(admin, origin, adminEmail);
    await admin.getByLabel("Authenticator code").fill(totp.generate());
    await button(admin, "Verify and sign in").click();
    await link(admin, "Administration").click();
    await link(admin, "Manage courses").click();
    await admin.getByLabel("Subject area").selectOption("talent-hunt");
    await admin.getByLabel("Course title").fill(title);
    await admin.getByLabel("Description").fill("A timed exam for eligible district students.");
    const levels = [
      ["school", "₹400", ["₹21,000", "₹15,000", "₹11,000"]],
      ["state", "₹1,000", ["₹51,000", "₹41,000", "₹31,000"]],
      ["national", "₹1,500", ["₹1,00,000", "₹81,000", "₹71,000"]],
      ["district", "₹800", ["₹31,000", "₹25,000", "₹21,000"]],
    ];
    for (const [level, fee, prizes] of levels) {
      await admin.getByLabel("Level").selectOption(level);
      assert.match(await admin.getByLabel("Level").locator("option:checked").innerText(), new RegExp(fee));
      await admin.getByText(`Prizes per category, from first to third: ${prizes.join(", ")}.`, { exact: true }).waitFor();
    }
    await admin.getByLabel("Eligible district").fill("Pune District");
    await admin.getByLabel("Exam opens").fill(new Date(Date.now() + 86_400_000).toISOString().slice(0, 16));
    await admin.getByLabel("Exam closes").fill(new Date(Date.now() + 90_000_000).toISOString().slice(0, 16));
    await button(admin, "Save draft").click();
    await admin.getByText("Course draft created.", { exact: true }).waitFor();
    await button(admin, `Publish ${title}`).press("Enter");
    await admin.getByText("Publish exactly one timed assessment before publishing this Talent Hunt.").waitFor();
    await link(admin, `Manage assessments for ${title}`).click();
    await heading(admin, `Assessments for ${title}`).waitFor();
    const courseId = new URL(admin.url()).pathname.split("/").at(-2);
    assert.equal((await admin.request.get(`${api}/talent-hunt/${courseId}`)).status(), 404);
    await admin.getByLabel("Assessment title").fill("District aptitude exam");
    await admin.getByLabel("Time limit in minutes").fill("20");
    await admin.getByRole("textbox", { name: "Question text", exact: true }).fill("What is 2 + 2?");
    await admin.getByRole("textbox", { name: "Option 1", exact: true }).fill("Four");
    await admin.getByRole("textbox", { name: "Option 2", exact: true }).fill("Five");
    await button(admin, "Save draft").click();
    await button(admin, "Publish assessment").click();
    await admin.getByText("Assessment published.", { exact: true }).waitFor();
    await link(admin, "Manage courses").click();
    await button(admin, `Publish ${title}`).press("Enter");
    await admin.getByText("Course published.", { exact: true }).waitFor();
    const publicListing = await admin.request.get(`${api}/talent-hunt/${courseId}`);
    const listingBody = await publicListing.json();
    assert.equal(publicListing.status(), 200, JSON.stringify(listingBody));
    const listing = listingBody.data;
    assert.deepEqual([listing.pricePaise, listing.lessonCount, listing.talentHunt.tier], [80_000, 0, "district"]);
    await link(admin, `Manage assessments for ${title}`).click();
    await button(admin, "District aptitude exam").click();
    await button(admin, "Create new version").click();
    await admin.getByText("The ranked exam is locked after the Talent Hunt is published.").waitFor();

    async function register(page, alias) {
      const email = `${alias}@example.test`;
      await page.goto(`${origin}/register`);
      await page.getByLabel("Email address").fill(email);
      await button(page, "Send verification link").click();
      await page.goto(await fixture.verificationLink(email));
      await page.getByLabel("Name", { exact: true }).fill(alias);
      await page.getByLabel("Password", { exact: true }).fill(password);
      await button(page, "Verify and create account").click();
      await page.getByText("Your account is ready. You can sign in now.").waitFor();
      await login(page, origin, email);
      await heading(page, "Membership exam").waitFor();
      const csrf = (await (await page.request.get(`${api}/auth/csrf`)).json()).data.token;
      return { Origin: origin, "X-CSRF-Token": csrf };
    }
    const headers = await register(student, "talent-first");
    await student.goto(`${origin}/learning/talent-hunt/${courseId}`);
    await student.getByText("First ₹31,000 · Second ₹25,000 · Third ₹21,000", { exact: true }).waitFor();
    const categoryField = student.getByLabel("Your academic category");
    const categories = ["grade-8", "grade-9", "grade-10", "grade-11", "grade-12", "undergraduate-1",
      "undergraduate-2", "undergraduate-3", "undergraduate-4", "postgraduate-1", "postgraduate-2"];
    assert.deepEqual(await categoryField.locator("option:not([disabled])").evaluateAll((options) => options.map(({ value }) => value)), categories);
    const outOfRange = await student.request.post(`${api}/talent-hunt/requests`, {
      headers, data: { grade: 6, location: "Pune District", courseId },
    });
    assert.equal(outOfRange.status(), 403);
    const mismatched = await student.request.post(`${api}/talent-hunt/requests`, {
      headers, data: { category: "grade-8", location: "Other District", courseId },
    });
    assert.equal(mismatched.status(), 403);
    const unknownCategory = await student.request.post(`${api}/talent-hunt/requests`, {
      headers, data: { category: "postgraduate-3", location: "Pune District", courseId },
    });
    assert.equal(unknownCategory.status(), 400);
    await categoryField.selectOption("grade-8");
    await student.getByLabel("Your district").fill("pune  district");
    await button(student, "Check eligibility and register").click();
    await button(student, "Continue to payment").waitFor();
    const [entry] = (await (await student.request.get(`${api}/me/talent-hunt`)).json()).data;
    const apiFor = (id) => `${api}/enrollments/${id}`;
    assert.equal((await student.request.get(`${apiFor(entry.id)}/assessments`)).status(), 404);
    assert.equal((await student.request.post(`${api}/talent-hunt/requests`, {
      headers, data: { category: "grade-9", location: "Pune District", courseId },
    })).status(), 409);
    await button(student, "Continue to payment").click();
    await button(student, "Pay with Razorpay").click();
    await student.getByRole("dialog", { name: "Simulated Razorpay Checkout" }).waitFor();
    const gatewayId = await student.evaluate(() => window.qaCheckout.order_id);
    assert.equal(gateway.orders.get(gatewayId).amount, 80_000);
    await button(student, "Close checkout").click();

    async function pay(id, eventId) {
      const payment = gateway.authorize(id);
      const order = gateway.capture(payment);
      await gateway.webhook(origin, eventId, "order.paid", { payment: { entity: payment }, order: { entity: order } });
      return payment;
    }
    await pay(gatewayId, "talent-entry-one");
    await button(student, "Check payment status").click();
    await link(student, "Open Talent Hunt").click();
    await heading(student, "Talent Hunt exam").waitFor();
    await student.getByText("Rankings are released after the exam closes.").waitFor();
    assert.equal(await button(student, "Start Talent Hunt exam").count(), 0);
    const ready = (await (await student.request.get(`${apiFor(entry.id)}/assessments`)).json()).data;
    const assessmentId = ready.available[0].id;
    const startPath = (id) => `${apiFor(id)}/assessments/${assessmentId}/attempts`;
    assert.equal((await student.request.post(startPath(entry.id), { headers })).status(), 409);

    async function entrant(page, alias, category) {
      const authHeaders = await register(page, alias);
      const apply = (selectedCategory) => page.request.post(`${api}/talent-hunt/requests`, {
        headers: authHeaders, data: { courseId, category: selectedCategory, location: "Pune District" },
      });
      const res = await apply(category);
      assert.equal(res.status(), 201);
      const { id } = (await res.json()).data;
      if (alias === "talent-late") {
        const cancelled = await page.request.post(`${apiFor(id)}/cancel`, { headers: authHeaders });
        assert.equal((await cancelled.json()).data.status, "cancelled");
        const renewed = await apply("postgraduate-2");
        assert.equal(renewed.status(), 201);
        assert.equal((await renewed.json()).data.id, id);
        const [stored] = await sql`SELECT academic_category FROM learning_talent_entries WHERE enrollment_id = ${id}`;
        assert.equal(stored.academicCategory, "postgraduate-2");
      }
      const paid = await payEnrollment(page, id, authHeaders, `paid-${alias}`);
      return { id, headers: authHeaders, paid };
    }

    async function payEnrollment(page, id, authHeaders, event, expectedPaise = 80_000) {
      const order = await page.request.post(`${api}/course-orders`, { headers: authHeaders, data: { enrollmentId: id } });
      assert.equal(order.status(), 200);
      const orderId = (await order.json()).data.id;
      const payment = await page.request.post(`${api}/course-orders/${orderId}/payment`, { headers: authHeaders });
      assert.equal(payment.status(), 200);
      const gatewayOrderId = (await payment.json()).data.orderId;
      assert.equal(gateway.orders.get(gatewayOrderId).amount, expectedPaise);
      return pay(gatewayOrderId, event);
    }
    const tie = await entrant(tiedStudent, "talent-tie", "grade-8");
    const late = await entrant(lateStudent, "talent-late", "postgraduate-1");
    const higherEd = await entrant(undergraduate, "talent-undergrad", "undergraduate-4");
    const other = await entrant(otherClassEntrant, "talent-third", "grade-8");
    assert.equal((await tiedStudent.request.get(`${apiFor(entry.id)}/talent-rankings`)).status(), 404);
    const [window] = await sql`UPDATE learning_talent_hunts
      SET opens_at = now() - interval '1 minute', closes_at = now() + interval '9 minutes'
      WHERE course_id = ${courseId} RETURNING closes_at`;
    assert.equal((await lateStudent.request.post(`${api}/talent-hunt/requests`, {
      headers: late.headers, data: { courseId, category: "postgraduate-2", location: "Pune District" },
    })).status(), 409);
    await student.reload();
    const startResponse = student.waitForResponse((response) => response.url() === startPath(entry.id));
    await button(student, "Start Talent Hunt exam").click();
    const publicAttempt = await (await startResponse).text();
    assert.doesNotMatch(publicAttempt, /correctOptionId/);
    assert.equal(JSON.parse(publicAttempt).data.expiresAt, window.closesAt.toISOString());
    await student.getByRole("radio", { name: "Four", exact: true }).check();
    await button(student, "Review submission").click();
    await button(student, "Submit and grade").click();
    await student.getByText("100% · Passed", { exact: true }).waitFor();
    assert.equal((await student.request.post(startPath(entry.id), { headers })).status(), 409);

    async function submitAnswer(page, { id, headers: entrantHeaders }, optionId, examId = assessmentId) {
      const started = await page.request.post(`${apiFor(id)}/assessments/${examId}/attempts`, { headers: entrantHeaders });
      assert.equal(started.status(), 200);
      const { id: attemptId, questions } = (await started.json()).data;
      const submitted = await page.request.post(`${apiFor(id)}/assessment-attempts/${attemptId}/submit`, {
        headers: entrantHeaders, data: { revision: 0, answers: [{ questionId: questions[0].id, optionId }] },
      });
      assert.equal(submitted.status(), 200);
    }
    await submitAnswer(tiedStudent, tie, "a");
    await submitAnswer(undergraduate, higherEd, "a");
    await submitAnswer(otherClassEntrant, other, "b");
    const lateAttempt = (await (await lateStudent.request.post(startPath(late.id), { headers: late.headers })).json()).data;
    await sql`UPDATE learning_assessment_attempts SET expires_at = now() - interval '1 second' WHERE _id = ${lateAttempt.id}`;
    assert.equal((await lateStudent.request.post(`${apiFor(late.id)}/assessment-attempts/${lateAttempt.id}/submit`, {
      headers: late.headers, data: { revision: 0, answers: [] },
    })).status(), 409);
    await link(student, "Back to assessments").click();
    await student.getByText("Rankings are released after the exam closes.").waitFor();
    await sql`UPDATE learning_talent_hunts SET opens_at = now() - interval '2 minutes', closes_at = now() - interval '1 second'
      WHERE course_id = ${courseId}`;
    await button(student, "Refresh rankings").click();
    await student.getByText("Your rank", { exact: false }).waitFor();
    await checkAccessibility(student, "Talent Hunt rankings");
    const rankings = (await (await student.request.get(`${apiFor(entry.id)}/talent-rankings`)).json()).data;
    assert.equal(rankings.tier, "district");
    assert.equal(rankings.entryCategory, "grade-8");
    assert.deepEqual(Object.keys(rankings.categoryBoards), categories);
    assert.deepEqual(rankings.entries.map(({ rank, scorePercent, prizePending, prizePaise }) =>
      [rank, scorePercent, prizePending, prizePaise]), [[1, 100, true, undefined], [1, 100, true, undefined], [3, 0, undefined, 2_100_000]]);
    assert.ok(rankings.entries.every((row) =>
      Object.keys(row).every((key) => ["entryCode", "rank", "scorePercent", "prizePaise", "prizePending"].includes(key))));
    assert.equal(rankings.ownResult.entryCode, rankings.entryCode);
    assert.deepEqual(rankings.categoryBoards["undergraduate-4"].map(({ rank, scorePercent, prizePaise }) =>
      [rank, scorePercent, prizePaise]), [[1, 100, 3_100_000]]);
    assert.deepEqual(rankings.categoryBoards["postgraduate-2"], []);
    await student.getByLabel("Ranking category").selectOption("undergraduate-4");
    await student.getByRole("table", { name: /District level rankings for Undergraduate year 4/ }).getByText("₹31,000", { exact: true }).waitFor();
    await student.getByLabel("Ranking category").selectOption("postgraduate-2");
    await student.getByText("There are no ranked results for Postgraduate year 2.", { exact: true }).waitFor();
    tie.paid.status = "refunded";
    tie.paid.amount_refunded = tie.paid.amount;
    await gateway.webhook(origin, "talent-refund", "refund.processed", {
      payment: { entity: tie.paid },
      refund: { entity: { id: "rfnd_talent", payment_id: tie.paid.id, amount: tie.paid.amount, currency: "INR", status: "processed" } },
    });
    assert.equal((await tiedStudent.request.get(`${apiFor(tie.id)}/talent-rankings`)).status(), 404);
    const updated = (await (await student.request.get(`${apiFor(entry.id)}/talent-rankings`)).json()).data;
    assert.deepEqual(updated.entries.map(({ rank, scorePercent, prizePaise }) =>
      [rank, scorePercent, prizePaise]), [[1, 100, 3_100_000], [2, 0, 2_500_000]]);
    await link(admin, "Manage courses").click();
    await button(admin, `Archive ${title}`).click();
    await button(admin, `Publish ${title}`).waitFor();
    assert.equal((await student.request.get(`${api}/talent-hunt/${courseId}`)).status(), 404);
    assert.equal((await student.request.get(`${apiFor(entry.id)}/talent-rankings`)).status(), 200);

    const adminToken = (await (await admin.request.get(`${api}/auth/csrf`)).json()).data.token;
    const adminHeaders = { Origin: origin, "X-CSRF-Token": adminToken };
    const nationalDraft = await admin.request.post(`${api}/admin/courses`, {
      headers: adminHeaders, data: {
        module: "talent-hunt", title: "National Talent Hunt", description: "A separate National exam.",
        pricePaise: 150_000, lessons: [], talentHunt: { tier: "national", location: null,
          opensAt: new Date(Date.now() + 86_400_000).toISOString(), closesAt: new Date(Date.now() + 90_000_000).toISOString() },
      },
    });
    assert.equal(nationalDraft.status(), 201);
    const { id: nationalId } = (await nationalDraft.json()).data;
    const nationalExamPath = `${api}/admin/courses/${nationalId}/assessments`;
    const nationalExam = await admin.request.post(nationalExamPath, {
      headers: adminHeaders, data: {
        title: "National aptitude exam", kind: "assessment", durationMinutes: 20, passPercent: 50, maxAttempts: 1, required: true,
        questions: [{ id: "q1", prompt: "What is 3 + 2?", options: [{ id: "a", text: "Five" }, { id: "b", text: "Six" }], correctOptionId: "a" }],
      },
    });
    assert.equal(nationalExam.status(), 201);
    const { id: nationalExamId, draft } = (await nationalExam.json()).data;
    assert.equal((await admin.request.post(`${nationalExamPath}/${nationalExamId}/publish`, {
      headers: adminHeaders, data: { version: draft.version, revision: draft.revision },
    })).status(), 200);
    assert.equal((await admin.request.patch(`${api}/admin/courses/${nationalId}`, {
      headers: adminHeaders, data: { status: "published" },
    })).status(), 200);
    const nationalRegistration = await student.request.post(`${api}/talent-hunt/requests`, {
      headers, data: { courseId: nationalId, category: "grade-8" },
    });
    assert.equal(nationalRegistration.status(), 201);
    const { id: nationalEntry } = (await nationalRegistration.json()).data;
    await payEnrollment(student, nationalEntry, headers, "paid-national", 150_000);
    await sql`UPDATE learning_talent_hunts SET opens_at = now() - interval '1 minute', closes_at = now() + interval '9 minutes'
      WHERE course_id = ${nationalId}`;
    await submitAnswer(student, { id: nationalEntry, headers }, "a", nationalExamId);
    await sql`UPDATE learning_talent_hunts SET closes_at = now() - interval '1 second' WHERE course_id = ${nationalId}`;
    const national = (await (await student.request.get(`${apiFor(nationalEntry)}/talent-rankings`)).json()).data;
    assert.equal(national.tier, "national");
    assert.deepEqual(national.categoryBoards["grade-8"], [national.ownResult]);
    assert.equal(national.ownResult.prizePaise, 10_000_000);
    assert.notEqual(national.entryCode, rankings.entryCode);
  } finally {
    await browser.close();
  }
});
