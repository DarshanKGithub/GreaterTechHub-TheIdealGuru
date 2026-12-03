import assert from "node:assert/strict";
import { checkAccessibility } from "./accessibility.mjs";
import test from "node:test";
import { chromium } from "playwright";
import { setup } from "./phase-one-fixture.mjs";

const password = "Synthetic language course test password";
const button = (page, name) => page.getByRole("button", { name, exact: true });
const link = (page, name) => page.getByRole("link", { name, exact: true });
const heading = (page, name) => page.getByRole("heading", { name, exact: true, level: 1 });

async function login(page, origin, email) {
  await page.goto(`${origin}/login`);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await button(page, "Sign in").click();
}

const lessons = [
  { title: "Introduce yourself", content: "Use the verb to be in a short introduction.", language: { skill: "grammar" } },
  { title: "Names and greetings", content: "Learn greetings for the start of a conversation.", language: { skill: "vocabulary" } },
  { title: "Say your name", content: "Use the model to introduce yourself.",
    language: { skill: "speaking", prompt: "Say hello and explain what you do.", modelPhrase: "Hello, I am a student." } },
];

test("English and foreign language courses reuse checkout and track lessons, spoken practice and quizzes", { timeout: 120_000 }, async (t) => {
  const { origin, sql, gateway, staffAccount, verificationLink } = await setup(t);
  const api = `${origin}/api/v1`;
  const browser = await chromium.launch({
    executablePath: process.env.TIG_E2E_BROWSER_EXECUTABLE,
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
  });
  try {
    const admin = await browser.newPage({ reducedMotion: "reduce" });
    const student = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
    await student.context().grantPermissions(["microphone"], { origin });
    for (const page of [admin, student]) page.setDefaultTimeout(10_000);
    const adminEmail = "language-admin@example.test";
    const studentEmail = "language-student@example.test";
    const totp = await staffAccount(adminEmail, password);
    await login(admin, origin, adminEmail);
    await admin.getByLabel("Authenticator code").fill(totp.generate());
    await button(admin, "Verify and sign in").click();
    await link(admin, "Administration").click();
    await link(admin, "Manage courses").click();
    await admin.getByLabel("Subject area").selectOption("english-language");
    assert.deepEqual(await admin.locator('select[name="language-option"] option').allTextContents(),
      ["Choose a language option", "General English · ₹500", "Home English · ₹1,000", "Daily English · ₹1,500", "Business English · ₹2,000"]);
    await admin.getByLabel("Language course option").selectOption("daily-english");
    const englishTitle = "Daily English speaking";
    await admin.getByLabel("Course title").fill(englishTitle);
    await admin.getByLabel("Description").fill("Grammar, vocabulary and spoken practice for daily conversations.");
    for (const [index, lesson] of lessons.entries()) {
      const group = admin.getByRole("group", { name: `Lesson ${index + 1}`, exact: true });
      await group.getByLabel("Lesson title").fill(lesson.title);
      await group.getByLabel("Lesson content").fill(lesson.content);
      if (lesson.language.skill === "speaking") {
        await group.getByLabel("Speaking prompt").fill(lesson.language.prompt);
        await group.getByLabel("Model phrase").fill(lesson.language.modelPhrase);
      }
    }
    const created = admin.waitForResponse((response) => response.url().endsWith("/api/v1/admin/courses") && response.request().method() === "POST");
    await button(admin, "Save draft").click();
    const english = (await (await created).json()).data;
    assert.deepEqual([english.languageOption, english.pricePaise, english.lessonCount], ["daily-english", 150_000, 3]);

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
    const publishCourse = (courseId, status) => adminCall("patch", `/admin/courses/${courseId}`, { status: "published" }, status);
    assert.equal((await publishCourse(english.id, 409)).code, "LANGUAGE_QUIZ_REQUIRED");
    async function quiz(courseId, kind, title, prompt, correct, wrong) {
      const path = `/admin/courses/${courseId}/assessments`;
      const created = await adminCall("post", path, {
        title, kind, durationMinutes: null, passPercent: 70, maxAttempts: 3, required: true,
        questions: [{ id: "q", prompt, correctOptionId: "a", options: [{ id: "a", text: correct }, { id: "b", text: wrong }] }],
      }, 201);
      await adminCall("post", `${path}/${created.id}/publish`, { version: 1, revision: 0 }, 200);
      return created.id;
    }
    const englishQuiz = await quiz(english.id, "quiz", "Daily greetings quiz", "Pick a greeting.", "Hello", "Goodbye");
    await publishCourse(english.id, 200);
    assert.equal((await adminCall("post", `/admin/courses/${english.id}/assessments/${englishQuiz}/archive`, {}, 409)).code,
      "LANGUAGE_QUIZ_REQUIRED");
    await admin.getByLabel("Subject area").selectOption("foreign-languages");
    assert.deepEqual(await admin.locator('select[name="language-option"] option').allTextContents(),
      ["Choose a language option", "German · ₹12,000", "Spanish · ₹12,000", "Swedish · ₹12,000", "Māori · ₹12,000"]);
    const maoriTitle = "Māori greetings";
    const maori = await adminCall("post", "/admin/courses", {
      module: "foreign-languages", languageOption: "maori", title: maoriTitle, description: "Practise greetings in Māori.",
      pricePaise: 0, lessons: lessons.map((lesson, index) => index !== 2 ? lesson : {
        ...lesson, language: { skill: "speaking", prompt: "Say hello to one person in Māori.", modelPhrase: "Tēnā koe." },
      }),
    }, 201);
    assert.deepEqual([maori.languageOption, maori.pricePaise], ["maori", 1_200_000]);
    const maoriQuiz = await quiz(maori.id, "assessment", "Māori greetings assessment", "Choose the greeting.", "Tēnā koe", "Haere rā");
    await publishCourse(maori.id, 200);

    await student.goto(`${origin}/register`);
    await student.getByLabel("Email address").fill(studentEmail);
    await button(student, "Send verification link").click();
    await student.goto(await verificationLink(studentEmail));
    await student.getByLabel("Name", { exact: true }).fill("Language Student");
    await student.getByLabel("Password", { exact: true }).fill(password);
    await button(student, "Verify and create account").click();
    await student.getByText("Your account is ready. You can sign in now.").waitFor();
    await login(student, origin, studentEmail);
    await heading(student, "Membership exam").waitFor();
    const headers = await csrf(student);
    const call = (method, path, data, status) => send(student, method, path, headers, data, status);
    await student.goto(`${origin}/learning`);
    await student.getByLabel("Subject area").selectOption("english-language");
    await student.getByLabel("Language course option").selectOption("daily-english");
    await link(student, englishTitle).click();
    await heading(student, englishTitle).waitFor();
    assert.equal(await student.getByText("Hello, I am a student.", { exact: true }).count(), 0);
    const enrolling = student.waitForResponse((response) => response.url().endsWith("/english-language/requests"));
    await button(student, "Enroll in course").click();
    const enrollment = (await (await enrolling).json()).data;
    const path = `/enrollments/${enrollment.id}`;
    await call("get", `/courses/${english.id}/lessons`, undefined, 404);
    assert.equal((await call("post", "/english-language/requests", { courseId: english.id }, 409)).code, "ENROLLMENT_EXISTS");

    async function pay(enrollmentId, expectedPrice, eventId) {
      const order = await call("post", "/course-orders", { enrollmentId }, 200);
      const upstream = await call("post", `/course-orders/${order.id}/payment`, {}, 200);
      assert.equal(upstream.amountPaise, expectedPrice);
      const payment = gateway.authorize(upstream.orderId);
      const paid = gateway.capture(payment);
      await gateway.webhook(origin, eventId, "order.paid", { payment: { entity: payment }, order: { entity: paid } });
    }
    await pay(enrollment.id, 150_000, "english-paid");
    await student.goto(`${origin}/learning/my/${enrollment.id}`);
    await heading(student, englishTitle).waitFor();
    await student.getByRole("heading", { name: "Grammar", exact: true }).waitFor();
    await student.getByRole("heading", { name: "Vocabulary", exact: true }).waitFor();
    const curriculum = await call("get", `/courses/${english.id}/lessons`, undefined, 200);
    const speaking = curriculum.find((lesson) => lesson.language?.skill === "speaking");
    assert.equal((await call("put", `${path}/progress/${speaking.id}`, {}, 409)).code, "SPEAKING_PRACTICE_REQUIRED");
    await adminCall("put", `${path}/speaking/${speaking.id}`, {}, 404);
    await call("put", `${path}/speaking/${curriculum[0].id}`, {}, 404);
    await button(student, speaking.title).click();
    await student.getByText("Hello, I am a student.", { exact: true }).waitFor();
    await checkAccessibility(student, "English spoken practice");
    await button(student, "Record your practice").click();
    await button(student, "Stop recording").waitFor();
    await student.waitForTimeout(300);
    await button(student, "Stop recording").click();
    const player = student.locator("audio");
    await player.waitFor();
    const recording = await player.evaluate(async (node) => ({
      url: node.src, size: (await (await fetch(node.src)).blob()).size,
    }));
    assert.match(recording.url, /^blob:/);
    assert.ok(recording.size > 0);
    await button(student, "Mark spoken practice complete").click();
    await student.getByText("1 of 1 spoken exercises completed", { exact: true }).waitFor();
    assert.deepEqual((await call("put", `${path}/speaking/${speaking.id}`, {}, 200)).languageProgress,
      { speakingExercises: 1, completedSpeakingExercises: 1 });
    const [stored] = await sql`SELECT count(*)::int AS count FROM learning_speaking_progress WHERE enrollment_id = ${enrollment.id}`;
    assert.equal(stored.count, 1);
    await student.reload();
    await button(student, speaking.title).click();
    await student.getByText("Spoken practice completed", { exact: true }).waitFor();
    assert.equal(await student.locator("audio").count(), 0);
    for (const lesson of curriculum) await call("put", `${path}/progress/${lesson.id}`, {}, 200);
    assert.equal((await call("get", `/me/learning/${enrollment.id}`, undefined, 200)).status, "active");
    await link(student, "Assessments").click();
    await button(student, "Start assessment").click();
    await student.getByRole("radio", { name: "Hello", exact: true }).check();
    await button(student, "Review submission").click();
    await button(student, "Submit and grade").click();
    await student.getByText("100% · Passed", { exact: true }).waitFor();
    assert.equal((await call("get", `/me/learning/${enrollment.id}`, undefined, 200)).status, "completed");

    await student.goto(`${origin}/learning`);
    await student.getByLabel("Subject area").selectOption("foreign-languages");
    await student.getByLabel("Language course option").selectOption("maori");
    await link(student, maoriTitle).click();
    await heading(student, maoriTitle).waitFor();
    await student.getByText("₹12,000", { exact: true }).waitFor();
    const second = await call("post", "/foreign-languages/requests", { courseId: maori.id }, 201);
    await pay(second.id, 1_200_000, "maori-paid");
    const foreignLessons = await call("get", `/courses/${maori.id}/lessons`, undefined, 200);
    const practice = foreignLessons.find((lesson) => lesson.language?.skill === "speaking");
    assert.equal(practice.language.modelPhrase, "Tēnā koe.");
    await student.goto(`${origin}/learning/my/${second.id}`);
    await button(student, practice.title).click();
    const model = student.getByText("Tēnā koe.", { exact: true });
    await model.waitFor();
    assert.equal(await model.getAttribute("lang"), "mi-NZ");
    const attempt = await call("post", `/enrollments/${second.id}/assessments/${maoriQuiz}/attempts`, {}, 200);
    const graded = await call("post", `/enrollments/${second.id}/assessment-attempts/${attempt.id}/submit`, {
      revision: 0, answers: [{ questionId: "q", optionId: "a" }],
    }, 200);
    assert.equal(graded.result.passed, true);
    await adminCall("patch", `/admin/courses/${maori.id}`, { status: "archived" }, 200);
    await call("get", `/foreign-languages/${maori.id}`, undefined, 404);
    assert.equal((await call("get", `/courses/${maori.id}/lessons`, undefined, 200)).length, 3);
  } finally {
    await browser.close();
  }
});
