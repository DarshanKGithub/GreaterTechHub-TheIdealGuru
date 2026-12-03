import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { setup } from "./phase-one-fixture.mjs";

const password = "Synthetic assessment QA password";
const button = (page, name) => page.getByRole("button", { name, exact: true });
const link = (page, name) => page.getByRole("link", { name, exact: true });
const heading = (page, name) => page.getByRole("heading", { name, exact: true, level: 1 });

async function login(page, origin, email) {
  await page.goto(`${origin}/login`);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await button(page, "Sign in").click();
}

test("course assessments publish versioned questions, grade timed attempts, and unlock completion when passed", { timeout: 120_000 }, async (t) => {
  const { origin, sql, staffAccount, verificationLink, legacyCourseDraft } = await setup(t);
  const browser = await chromium.launch({ executablePath: process.env.TIG_E2E_BROWSER_EXECUTABLE });
  try {
    const admin = await browser.newPage();
    const student = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    for (const page of [admin, student]) page.setDefaultTimeout(10_000);
    const adminEmail = "assessment-admin@example.test";
    const studentEmail = "assessment-student@example.test";
    const title = "English practice course";
    const courseId = await legacyCourseDraft(title, 0, ["Say hello when you meet someone."]);
    const totp = await staffAccount(adminEmail, password);
    await login(admin, origin, adminEmail);
    await admin.getByLabel("Authenticator code").fill(totp.generate());
    await button(admin, "Verify and sign in").click();
    await link(admin, "Administration").click();
    await link(admin, "Manage courses").click();
    await button(admin, `Publish ${title}`).click();
    await admin.getByText("Course published.", { exact: true }).waitFor();
    await link(admin, `Manage assessments for ${title}`).click();
    await heading(admin, `Assessments for ${title}`).waitFor();
    const bank = `${origin}/api/v1/admin/courses/${courseId}/assessments`;
    await admin.getByLabel("Assessment title").fill("Greetings quiz");
    await admin.getByLabel("Time limit in minutes").fill("10");
    await admin.getByLabel("Attempts per version").fill("2");
    await admin.getByLabel("Passing is required to complete the course").check();
    const first = admin.getByRole("group", { name: "Question 1", exact: true });
    await first.getByLabel("Question text").fill("What is a greeting?");
    await first.getByRole("textbox", { name: "Option 1", exact: true }).fill("Hello");
    await first.getByRole("textbox", { name: "Option 2", exact: true }).fill("Farewell");
    await button(admin, "Add question").click();
    const second = admin.getByRole("group", { name: "Question 2", exact: true });
    await second.getByLabel("Question text").fill("What can you say in the morning?");
    await second.getByRole("textbox", { name: "Option 1", exact: true }).fill("Good night");
    await second.getByRole("textbox", { name: "Option 2", exact: true }).fill("Good morning");
    await second.getByLabel("Correct answer").selectOption("b");
    await button(admin, "Save draft").click();
    await admin.getByText("Assessment draft saved.", { exact: true }).waitFor();

    await student.goto(`${origin}/register`);
    await student.getByLabel("Email address").fill(studentEmail);
    await button(student, "Send verification link").click();
    await student.goto(await verificationLink(studentEmail));
    await student.getByLabel("Name", { exact: true }).fill("Assessment Student");
    await student.getByLabel("Password", { exact: true }).fill(password);
    await button(student, "Verify and create account").click();
    await student.getByText("Your account is ready. You can sign in now.").waitFor();
    await login(student, origin, studentEmail);
    await heading(student, "Membership exam").waitFor();
    assert.equal((await student.request.get(bank)).status(), 403);
    await student.goto(`${origin}/learning/english-language/${courseId}`);
    await button(student, "Enroll for free").click();
    await link(student, "Open lessons").click();
    await student.getByText("Say hello when you meet someone.", { exact: true }).waitFor();
    const enrollmentId = new URL(student.url()).pathname.split("/").at(-1);
    const api = `${origin}/api/v1/enrollments/${enrollmentId}`;
    const readProgress = async () => (await (await student.request.get(`${origin}/api/v1/me/learning/${enrollmentId}`)).json()).data;
    assert.deepEqual((await (await student.request.get(`${api}/assessments`)).json()).data.available, []);
    assert.equal((await admin.request.get(`${api}/assessments`)).status(), 404);

    await button(admin, "Publish assessment").click();
    await admin.getByText("Assessment published.", { exact: true }).waitFor();
    await student.reload();
    await student.getByText("0 of 1 required assessments passed", { exact: true }).waitFor();
    await button(student, "Mark as complete").click();
    await student.getByText("1 of 1 lessons completed", { exact: true }).waitFor();
    assert.equal((await readProgress()).status, "active");
    const pdfUrl = `${api}/certificate/pdf`;
    assert.equal((await student.request.get(pdfUrl)).status(), 404);
    await link(student, "Assessments").click();
    await button(student, "Start assessment").click();
    await student.getByRole("timer").waitFor();

    function attemptUrl() { return `${api}/assessment-attempts/${new URL(student.url()).pathname.split("/").at(-1)}`; }
    async function grade() {
      await button(student, "Review submission").click();
      await button(student, "Submit and grade").click();
      await student.getByRole("heading", { name: "Assessment result", exact: true }).waitFor();
    }
    const originalResponse = await student.request.get(attemptUrl());
    assert.equal(originalResponse.status(), 200);
    const originalBody = await originalResponse.text();
    assert.doesNotMatch(originalBody, /correctOptionId/);
    const original = JSON.parse(originalBody).data;
    assert.equal((await admin.request.get(attemptUrl())).status(), 404);
    await student.getByRole("radio", { name: "Hello", exact: true }).check();
    await grade();
    await student.getByText("50% · Did not pass", { exact: true }).waitFor();
    assert.equal((await readProgress()).passedRequiredAssessments, 0);
    await link(student, "Back to assessments").click();
    await button(student, "Start assessment").click();
    await student.getByRole("timer").waitFor();
    const secondUrl = attemptUrl();
    await student.getByRole("radio", { name: "Hello", exact: true }).check();
    await button(student, "Save answers").click();
    await student.getByText("Answers saved.", { exact: true }).waitFor();
    const saved = (await (await student.request.get(secondUrl)).json()).data;
    const csrf = (await (await student.request.get(`${origin}/api/v1/auth/csrf`)).json()).data.token;
    const headers = { Origin: origin, "X-CSRF-Token": csrf };
    const repeatStart = await student.request.post(`${api}/assessments/${original.assessmentId}/attempts`, { headers });
    assert.equal((await repeatStart.json()).data.id, saved.id);
    const bad = await student.request.post(`${secondUrl}/answers`, {
      headers, data: { revision: saved.revision, answers: [{ questionId: saved.questions[0].id, optionId: "nonexistent" }] },
    });
    assert.equal(bad.status(), 400);

    await button(admin, "Create new version").click();
    await admin.getByText("New version draft created.", { exact: true }).waitFor();
    await first.getByLabel("Question text").fill("Which phrase starts a conversation?");
    await first.getByLabel("Correct answer").selectOption("b");
    await button(admin, "Save changes").click();
    await admin.getByText("Assessment draft updated.", { exact: true }).waitFor();
    await button(admin, "Publish assessment").click();
    await admin.getByText("Assessment published.", { exact: true }).waitFor();
    await student.reload();
    await student.getByRole("radio", { name: "Hello", exact: true }).waitFor();
    assert.equal(await student.getByRole("radio", { name: "Hello", exact: true }).isChecked(), true);
    const resumed = (await (await student.request.get(secondUrl)).json()).data;
    assert.deepEqual([resumed.version, resumed.expiresAt, resumed.questions[0].prompt], [1, saved.expiresAt, "What is a greeting?"]);
    await student.getByRole("radio", { name: "Good morning", exact: true }).check();
    await grade();
    await student.getByText("100% · Passed", { exact: true }).waitFor();
    const retry = await student.request.post(`${secondUrl}/submit`, { headers, data: { revision: saved.revision, answers: [] } });
    assert.equal((await retry.json()).data.result.scorePercent, 100);
    assert.deepEqual(
      (({ status, requiredAssessments, passedRequiredAssessments }) => [status, requiredAssessments, passedRequiredAssessments])(await readProgress()),
      ["completed", 1, 1],
    );
    const certificateCode = (await readProgress()).certificateCode;
    assert.match(certificateCode, /^[a-f0-9]{32}$/);
    const [issued] = await sql`SELECT count(*)::int AS count FROM learning_certificates WHERE enrollment_id = ${enrollmentId}`;
    assert.equal(issued.count, 1);
    assert.equal((await admin.request.get(pdfUrl)).status(), 404);
    const visitor = await browser.newPage();
    visitor.setDefaultTimeout(10_000);
    assert.equal((await visitor.request.get(pdfUrl)).status(), 401);
    assert.equal((await visitor.request.get(`${origin}/api/v1/certificates/verify/${"0".repeat(32)}`)).status(), 404);
    const renamed = await student.request.patch(`${origin}/api/v1/me`, { headers, data: { name: "Updated profile name" } });
    assert.equal(renamed.status(), 200);
    const proofResponse = await visitor.request.get(`${origin}/api/v1/certificates/verify/${certificateCode}`);
    assert.equal(proofResponse.status(), 200);
    assert.match(proofResponse.headers()["x-robots-tag"], /noindex/);
    const proof = (await proofResponse.json()).data;
    assert.deepEqual(Object.keys(proof).sort(), ["code", "courseTitle", "issuedAt", "recipientName", "status", "test"]);
    assert.deepEqual([proof.status, proof.recipientName, proof.courseTitle], ["valid", "Assessment Student", title]);
    await visitor.goto(`${origin}/certificates/verify`);
    await visitor.getByLabel("Certificate code").fill(certificateCode.toUpperCase());
    await button(visitor, "Verify certificate").click();
    await visitor.getByRole("heading", { name: "Valid certificate" }).waitFor();
    await visitor.getByText("Assessment Student", { exact: true }).waitFor();

    await link(student, "View course progress").click();
    const ready = student.waitForEvent("download");
    await button(student, "Download certificate").click();
    const download = await ready;
    assert.equal(download.suggestedFilename(), "course-certificate.pdf");
    const stream = await download.createReadStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    const pdf = Buffer.concat(chunks);
    assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
    assert.ok(pdf.includes(Buffer.from(`/certificates/verify/${certificateCode}`)));

    await link(student, "Assessments").click();
    await button(student, "Start assessment").click();
    await student.getByRole("timer").waitFor();
    const expiredUrl = attemptUrl();
    const latest = (await (await student.request.get(expiredUrl)).json()).data;
    assert.equal(latest.version, 2);
    await sql`UPDATE learning_assessment_attempts SET expires_at = now() - interval '1 second' WHERE _id = ${latest.id}`;
    const late = await student.request.post(`${expiredUrl}/submit`, { headers, data: { revision: latest.revision, answers: [] } });
    assert.equal(late.status(), 409);
    await student.reload();
    await student.getByText("Time expired before submission. This attempt has no score.", { exact: true }).waitFor();
    const startUrl = `${api}/assessments/${original.assessmentId}/attempts`;
    const another = await student.request.post(startUrl, { headers });
    assert.equal(another.status(), 200);
    const lastAttempt = (await another.json()).data;
    assert.deepEqual([lastAttempt.version, lastAttempt.number], [2, 2]);
    await sql`UPDATE learning_assessment_attempts SET expires_at = now() - interval '1 second' WHERE _id = ${lastAttempt.id}`;
    const blocked = await student.request.post(startUrl, { headers });
    assert.equal(blocked.status(), 409);
    assert.equal((await blocked.json()).error.code, "ASSESSMENT_ATTEMPT_LIMIT");
    await button(admin, "Archive assessment").click();
    await admin.getByText("Assessment archived.", { exact: true }).waitFor();
    await link(student, "Back to assessments").click();
    await student.getByText("There are no published assessments for this course.", { exact: true }).waitFor();
    assert.equal((await readProgress()).status, "completed");
  } finally {
    await browser.close();
  }
});
