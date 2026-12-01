import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { newId } from "../../apps/api/dist/db/database.js";
import { hashPassword } from "../../apps/api/dist/modules/auth/credentials.js";
import { checkAccessibility } from "./accessibility.mjs";
import { setup } from "./phase-one-fixture.mjs";

const password = "Synthetic class dashboard test password";
const button = (page, name) => page.getByRole("button", { name, exact: true });
const link = (page, name) => page.getByRole("link", { name, exact: true });
const heading = (page, name) => page.getByRole("heading", { name, exact: true, level: 1 });

test("Class assignments govern teacher edits and private student records", { timeout: 120_000 }, async (t) => {
  const { origin, sql, staffAccount } = await setup(t);
  const api = `${origin}/api/v1`;
  const browser = await chromium.launch({ executablePath: process.env.TIG_E2E_BROWSER_EXECUTABLE });
  try {
    const admin = await browser.newPage({ reducedMotion: "reduce" });
    const teacher = await browser.newPage({ reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
    const replacement = await browser.newPage({ reducedMotion: "reduce" });
    const student = await browser.newPage({ reducedMotion: "reduce" });
    for (const page of [admin, teacher, replacement, student]) page.setDefaultTimeout(10_000);

    const hash = await hashPassword(password);
    async function account(alias, name, role) {
      const id = newId();
      const email = `${alias}@example.test`;
      await sql`INSERT INTO users (_id, email, name, status, password_hash, roles)
        VALUES (${id}, ${email}, ${name}, 'active', ${hash}, ARRAY[${role}]::text[])`;
      return { id, email, name };
    }
    const firstTeacher = await account("first-teacher", "Anita Teacher", "teacher");
    const secondTeacher = await account("second-teacher", "Ravi Teacher", "teacher");
    const learner = await account("first-learner", "Asha Student", "student");
    const peer = await account("peer-learner", "Meera Student", "student");
    const outsider = await account("outside-learner", "Outside Student", "student");
    const adminEmail = "classes-admin@example.test";
    const totp = await staffAccount(adminEmail, password);

    async function login(page, email, authenticator) {
      await page.goto(`${origin}/login`);
      await page.getByLabel("Email address").fill(email);
      await page.getByLabel("Password").fill(password);
      await button(page, "Sign in").click();
      if (authenticator) {
        await page.getByLabel("Authenticator code").fill(authenticator.generate());
        await button(page, "Verify and sign in").click();
      }
    }
    async function caller(page) {
      const { data } = await (await page.request.get(`${api}/auth/csrf`)).json();
      const headers = { Origin: origin, "X-CSRF-Token": data.token };
      return async (method, path, status, body) => {
        const response = await page.request[method](`${api}${path}`, { headers, data: body });
        const result = response.status() === 204 ? undefined : await response.json();
        assert.equal(response.status(), status, JSON.stringify(result));
        assert.equal(response.headers()["cache-control"], "private, no-store");
        return result?.data ?? result?.error;
      };
    }

    assert.equal((await teacher.request.get(`${api}/teacher/classes`)).status(), 401);
    await login(admin, adminEmail, totp);
    await link(admin, "Administration").click();
    await link(admin, "Manage classes").click();
    await admin.getByLabel("Class name").fill("Mathematics A");
    await admin.getByLabel("Teacher email").fill(firstTeacher.email);
    await button(admin, "Create class").click();
    await link(admin, "Mathematics A").click();
    await heading(admin, "Mathematics A").waitFor();
    const firstId = new URL(admin.url()).pathname.split("/").at(-1);
    await admin.getByLabel("Student email").fill(learner.email);
    await button(admin, "Add student").click();
    await admin.getByText(learner.name, { exact: true }).waitFor();
    const manage = await caller(admin);
    const adminClass = `/admin/classes/${firstId}`;
    await manage("put", `${adminClass}/students`, 200, { studentEmail: peer.email });
    const second = (await manage("post", "/admin/classes", 201, { title: "Mathematics B", teacherEmail: secondTeacher.email })).classroom.id;
    await manage("put", `/admin/classes/${second}/students`, 200, { studentEmail: outsider.email });
    await manage("post", "/admin/classes", 404, { title: "Invalid assignment", teacherEmail: outsider.email });

    await login(teacher, firstTeacher.email);
    await heading(teacher, "Teacher dashboard").waitFor();
    await teacher.waitForURL("**/teacher");
    await link(teacher, "Mathematics A").click();
    await heading(teacher, "Mathematics A").waitFor();
    const teach = await caller(teacher);
    const classroom = `/teacher/classes/${firstId}`;
    const otherClass = `/teacher/classes/${second}`;
    assert.deepEqual((await teach("get", "/teacher/classes", 200)).map(({ id }) => id), [firstId]);
    await teach("get", "/admin/classes", 403);
    await teach("get", "/me/classes", 403);
    await teach("get", otherClass, 404);
    await teach("post", `${otherClass}/lessons`, 404, { title: "Unassigned", content: "Unassigned" });
    await teach("post", `${otherClass}/assessments`, 404, { title: "Unassigned", instructions: "Unassigned", maxPoints: 10, dueOn: null });
    await teach("put", `${otherClass}/students/${outsider.id}/attendance`, 404, { day: "2026-01-01", status: "present" });
    await teach("put", `${classroom}/students/${outsider.id}/attendance`, 404, { day: "2026-01-01", status: "present" });

    await teacher.getByLabel("Lesson title", { exact: true }).fill("Fractions");
    await teacher.getByLabel("Lesson content", { exact: true }).fill("Compare two fractions with a common denominator.");
    await button(teacher, "Add lesson").click();
    await teacher.getByText("Lesson saved.", { exact: true }).waitFor();
    await teacher.locator("summary").filter({ hasText: /^Fractions$/ }).click();
    const lessonEdit = teacher.locator("details").filter({ has: teacher.getByRole("button", { name: "Save lesson changes" }) });
    await lessonEdit.getByLabel("Lesson content").fill("Find a common denominator before comparing fractions.");
    await lessonEdit.getByRole("button", { name: "Save lesson changes" }).click();
    await teacher.getByText("Lesson saved.", { exact: true }).waitFor();

    await teacher.getByLabel("Assessment title").fill("Fractions exercise");
    await teacher.getByLabel("Assessment instructions").fill("Show how you compare 2/3 and 3/4.");
    await teacher.getByLabel("Maximum points").fill("10");
    await button(teacher, "Add assessment").click();
    await teacher.getByText("Assessment saved.", { exact: true }).waitFor();
    await teacher.getByText("Fractions exercise · 10 points", { exact: true }).click();
    await teacher.getByLabel(`Points for ${learner.name}`).fill("8");
    await button(teacher, `Save mark for ${learner.name}`).click();
    await teacher.getByText("Mark saved.", { exact: true }).waitFor();

    const day = new Date().toISOString().slice(0, 10);
    await teacher.getByRole("combobox", { name: `Attendance for ${learner.name}` }).selectOption("present");
    await button(teacher, `Save attendance for ${learner.name}`).click();
    await teacher.getByText("Attendance saved.", { exact: true }).waitFor();
    await checkAccessibility(teacher, "Teacher class and attendance");
    const detail = await teach("get", `${classroom}?day=${day}`, 200);
    assert.deepEqual(detail.students.map(({ id }) => id).sort(), [learner.id, peer.id].sort());
    assert.equal(detail.lessons[0].content, "Find a common denominator before comparing fractions.");
    assert.deepEqual(detail.attendance, [{ day, status: "present", studentId: learner.id }]);
    const assessmentId = detail.assessments[0].id;
    const mark = `${classroom}/assessments/${assessmentId}/marks`;
    await teach("put", `${mark}/${peer.id}`, 204, { points: 4 });
    await teach("put", `${mark}/${outsider.id}`, 404, { points: 7 });
    await teach("put", `${mark}/${learner.id}`, 400, { points: 11 });
    await teach("put", `${classroom}/students/${learner.id}/attendance`, 400, { day: "2099-01-01", status: "present" });
    const missingCsrf = await teacher.request.put(`${api}${mark}/${learner.id}`, { data: { points: 1 } });
    assert.equal(missingCsrf.status(), 403);

    await login(student, learner.email);
    await heading(student, "Membership exam").waitFor();
    await student.goto(`${origin}/classes`);
    await link(student, "Mathematics A").click();
    await heading(student, "Mathematics A").waitFor();
    await student.getByText("Your mark 8 of 10", { exact: true }).waitFor();
    const learn = await caller(student);
    const own = await learn("get", `/me/classes/${firstId}`, 200);
    assert.equal(own.assessments[0].points, 8);
    assert.deepEqual(own.attendance, [{ day, status: "present" }]);
    assert.ok(!JSON.stringify(own).includes(peer.id));
    assert.ok(!Object.hasOwn(own, "students"));
    await learn("get", `/me/classes/${second}`, 404);
    await learn("get", classroom, 403);

    await login(replacement, secondTeacher.email);
    await heading(replacement, "Teacher dashboard").waitFor();
    const teachReplacement = await caller(replacement);
    const otherLesson = await teachReplacement("post", `${otherClass}/lessons`, 201, { title: "Other lesson", content: "Class B only" });
    await teach("patch", `${classroom}/lessons/${otherLesson.id}`, 404, { title: "Other lesson", content: "Wrong class" });
    await teachReplacement("get", classroom, 404);
    await admin.reload();
    await admin.getByLabel("Replacement teacher email").fill(secondTeacher.email);
    await button(admin, "Assign teacher").click();
    await admin.getByText("Teacher assigned.", { exact: true }).waitFor();
    await teach("get", classroom, 404);
    await teach("put", `${mark}/${learner.id}`, 404, { points: 9 });
    assert.equal((await teachReplacement("get", classroom, 200)).assessments[0].marks.length, 2);

    await button(admin, `Remove ${learner.name} from class`).click();
    await admin.getByText("Student removed.", { exact: true }).waitFor();
    await learn("get", `/me/classes/${firstId}`, 404);
    await teachReplacement("put", `${mark}/${learner.id}`, 404, { points: 9 });
    const updated = await teachReplacement("get", `${classroom}?day=${day}`, 200);
    assert.deepEqual(updated.students, [{ id: peer.id, name: peer.name }]);
    assert.deepEqual(updated.assessments[0].marks, [{ studentId: peer.id, points: 4 }]);
    assert.deepEqual(updated.attendance, []);
  } finally {
    await browser.close();
  }
});
