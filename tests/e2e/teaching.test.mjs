import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { newId } from "../../apps/api/dist/db/database.js";
import { hashPassword } from "../../apps/api/dist/modules/auth/credentials.js";
import { checkAccessibility } from "./accessibility.mjs";
import { setup } from "./phase-one-fixture.mjs";
import { checkWorkspaceNavigation } from "./workspace-navigation.mjs";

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
      await page.getByLabel("Password", { exact: true }).fill(password);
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
    const accountMenu = teacher.getByRole("navigation", { name: "Teacher account" });
    const profile = accountMenu.locator("summary");
    await profile.getByText(firstTeacher.name, { exact: true }).waitFor();
    await profile.getByText("AT", { exact: true }).waitFor();
    await profile.click();
    await link(accountMenu, "Settings").click();
    await heading(teacher, "My account").waitFor();
    await link(teacher, "Teacher dashboard").click();
    await teacher.waitForURL("**/teacher");
    const teacherMenu = button(teacher, "Teacher menu");
    const teacherNav = teacher.getByRole("navigation", { name: "Teacher navigation" });
    await teacherMenu.click();
    await link(teacherNav, "My Classes").click();
    await heading(teacher, "My Classes").waitFor();
    await teacher.getByRole("dialog", { name: "Teacher menu" }).waitFor({ state: "hidden" });
    await link(teacher, "Mathematics A").click();
    await heading(teacher, "Mathematics A").waitFor();
    const tools = teacher.getByRole("navigation", { name: "Class tools" });
    for (const [title, id] of [["Students", "students"], ["Attendance", "attendance"], ["Lessons", "lessons"],
      ["Assessments", "assessments"], ["Marks", "marks"], ["Live sessions", "live-sessions"]]) {
      assert.equal(await link(tools, title).getAttribute("href"), `/teacher/classes/${firstId}/${id}`);
    }
    assert.equal(await teacher.getByRole("region", { name: "Attendance" }).count(), 0);
    await link(tools, "Students").click();
    await teacher.waitForURL(`**/teacher/classes/${firstId}/students`);
    await teacher.getByRole("region", { name: "Students" }).getByText(learner.name, { exact: true }).waitFor();
    assert.equal(await link(tools, "Students").getAttribute("aria-current"), "page");
    await teacherMenu.click();
    assert.equal(await link(teacherNav, "My Classes").getAttribute("aria-current"), "location");
    await teacher.keyboard.press("Escape");
    await link(tools, "Class overview").click();
    await teacher.waitForURL(`**/teacher/classes/${firstId}`);
    await heading(teacher, "Mathematics A").waitFor();
    const teach = await caller(teacher);
    const classroom = `/teacher/classes/${firstId}`;
    const otherClass = `/teacher/classes/${second}`;
    assert.deepEqual((await teach("get", "/teacher/classes", 200)).map(({ id }) => id), [firstId]);
    await teach("get", "/admin/classes", 403);
    await teach("get", "/me/classes", 403);
    await teach("get", otherClass, 404);
    await teacher.goto(`${origin}${otherClass}/lessons`);
    await teacher.getByRole("alert").getByText("Class not found.", { exact: true }).waitFor();
    assert.equal(await tools.count(), 0);
    await teacher.goto(`${origin}${classroom}`);
    await teach("post", `${otherClass}/lessons`, 404, { title: "Unassigned", content: "Unassigned" });
    await teach("post", `${otherClass}/assessments`, 404, { title: "Unassigned", instructions: "Unassigned", maxPoints: 10, dueOn: null });
    await teach("put", `${otherClass}/students/${outsider.id}/attendance`, 404, { day: "2026-01-01", status: "present" });
    await teach("put", `${classroom}/students/${outsider.id}/attendance`, 404, { day: "2026-01-01", status: "present" });

    const schedule = `${classroom}/sessions`;
    const meetingUrl = "https://meet.example.test/fractions";
    const starts = new Date(Date.now() + 2 * 86_400_000);
    starts.setSeconds(0, 0);
    const ends = new Date(starts.getTime() + 3_600_000);
    const localTime = (date) => new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
    const sessionDraft = { title: "Fractions live session", startsAt: starts.toISOString(), endsAt: ends.toISOString(), meetingUrl };
    await teach("post", `${otherClass}/sessions`, 404, sessionDraft);
    await teach("post", schedule, 400, { ...sessionDraft, meetingUrl: "http://meet.example.test/fractions" });
    await teach("post", schedule, 400, { ...sessionDraft, endsAt: starts.toISOString() });
    await link(tools, "Live sessions").click();
    await teacher.getByText("New live session", { exact: true }).click();
    await teacher.getByLabel("Session title").fill(sessionDraft.title);
    await teacher.getByLabel("Starts (local time)").fill(localTime(starts));
    await teacher.getByLabel("Ends (local time)").fill(localTime(ends));
    await teacher.getByLabel("Meeting link", { exact: true }).fill(meetingUrl);
    await button(teacher, "Schedule session").click();
    await teacher.getByText("Live session scheduled.", { exact: true }).waitFor();
    const [session] = await teach("get", schedule, 200);
    assert.equal(session.meetingUrl, meetingUrl);
    await teach("post", schedule, 409, { ...sessionDraft, title: "Conflicting session" });
    await teacher.getByText("Edit session", { exact: true }).click();
    const editSession = teacher.locator("details").filter({ has: button(teacher, "Save session changes") });
    const movedStart = new Date(starts.getTime() + 3_600_000);
    const movedEnd = new Date(ends.getTime() + 3_600_000);
    await editSession.getByLabel("Session title").fill("Fractions discussion");
    await editSession.getByLabel("Starts (local time)").fill(localTime(movedStart));
    await editSession.getByLabel("Ends (local time)").fill(localTime(movedEnd));
    await button(editSession, "Save session changes").click();
    await teacher.getByText("Live session updated.", { exact: true }).waitFor();
    const [rescheduled] = await teach("get", schedule, 200);
    assert.equal(rescheduled.startsAt, movedStart.toISOString());
    assert.equal(rescheduled.endsAt, movedEnd.toISOString());
    await teach("patch", `${schedule}/${session.id}`, 409, { action: "cancel", revision: session.revision });
    await checkAccessibility(teacher, "Teacher live-session schedule");

    await link(tools, "Lessons").click();
    await teacher.waitForURL(`**/teacher/classes/${firstId}/lessons`);
    await teacher.getByText("New lesson", { exact: true }).click();
    await teacher.getByLabel("Lesson title", { exact: true }).fill("Fractions");
    await teacher.getByLabel("Lesson content", { exact: true }).fill("Compare two fractions with a common denominator.");
    await button(teacher, "Add lesson").click();
    await teacher.getByText("Lesson saved.", { exact: true }).waitFor();
    await teacher.locator("summary").filter({ hasText: /^Fractions$/ }).click();
    const lessonEdit = teacher.locator("details").filter({ has: teacher.getByRole("button", { name: "Save lesson changes" }) });
    await lessonEdit.getByLabel("Lesson content").fill("Find a common denominator before comparing fractions.");
    await lessonEdit.getByRole("button", { name: "Save lesson changes" }).click();
    await teacher.getByText("Lesson saved.", { exact: true }).waitFor();

    await link(tools, "Assessments").click();
    await teacher.waitForURL(`**/teacher/classes/${firstId}/assessments`);
    await teacher.getByText("New assessment", { exact: true }).click();
    await teacher.getByLabel("Assessment title").fill("Fractions exercise");
    await teacher.getByLabel("Assessment instructions").fill("Show how you compare 2/3 and 3/4.");
    await teacher.getByLabel("Maximum points").fill("10");
    await button(teacher, "Add assessment").click();
    await teacher.getByText("Assessment saved.", { exact: true }).waitFor();
    await teacher.getByText("Fractions exercise · 10 points", { exact: true }).click();
    const assessmentEdit = teacher.locator("details").filter({ has: button(teacher, "Save assessment changes") });
    await assessmentEdit.getByLabel("Assessment instructions").fill("Show your work when comparing 2/3 and 3/4.");
    await button(assessmentEdit, "Save assessment changes").click();
    await teacher.getByText("Assessment saved.", { exact: true }).waitFor();
    await link(tools, "Marks").click();
    await teacher.waitForURL(`**/teacher/classes/${firstId}/marks`);
    await teacher.getByRole("region", { name: "Marks" }).getByText("Fractions exercise", { exact: true }).click();
    await teacher.getByLabel(`Points for ${learner.name}`).fill("8");
    await button(teacher, `Save mark for ${learner.name}`).click();
    await teacher.getByText("Mark saved.", { exact: true }).waitFor();

    const day = new Date().toISOString().slice(0, 10);
    await link(tools, "Attendance").click();
    await teacher.waitForURL(`**/teacher/classes/${firstId}/attendance`);
    await teacher.getByRole("combobox", { name: `Attendance for ${learner.name}` }).selectOption("present");
    await button(teacher, `Save attendance for ${learner.name}`).click();
    await teacher.getByText("Attendance saved.", { exact: true }).waitFor();
    await checkAccessibility(teacher, "Teacher class and attendance");
    const detail = await teach("get", `${classroom}?day=${day}`, 200);
    assert.deepEqual(detail.students.map(({ id }) => id).sort(), [learner.id, peer.id].sort());
    assert.equal(detail.lessons[0].content, "Find a common denominator before comparing fractions.");
    assert.equal(detail.assessments[0].instructions, "Show your work when comparing 2/3 and 3/4.");
    assert.deepEqual(detail.attendance, [{ day, status: "present", studentId: learner.id }]);
    const assessmentId = detail.assessments[0].id;
    const mark = `${classroom}/assessments/${assessmentId}/marks`;
    const futureDate = (days) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
    await teach("post", `${classroom}/assessments`, 201, { title: "Later worksheet", instructions: "Practice", maxPoints: 10, dueOn: futureDate(5) });
    await teach("post", `${classroom}/assessments`, 201, { title: "Earlier worksheet", instructions: "Practice", maxPoints: 10, dueOn: futureDate(2) });
    const overview = await teach("get", "/teacher/overview", 200);
    assert.deepEqual(overview.pendingMarks.map(({ title, missing }) => ({ title, missing })), [{ title: "Fractions exercise", missing: 1 }]);
    assert.deepEqual(overview.upcoming.map(({ title }) => title), ["Earlier worksheet", "Later worksheet"]);
    assert.equal(overview.activity[0].title, "Earlier worksheet");
    assert.equal(overview.upcomingSessions[0].title, "Fractions discussion");
    assert.equal(Object.hasOwn(overview.upcomingSessions[0], "meetingUrl"), false);
    await teacher.goto(`${origin}/teacher`);
    await teacher.getByRole("region", { name: "Marks to record" }).getByText("1 mark to record", { exact: true }).waitFor();
    await teacher.getByRole("region", { name: "Upcoming live sessions" }).getByRole("link", { name: "Fractions discussion" }).waitFor();
    assert.equal(await teacher.getByText("Mathematics B", { exact: true }).count(), 0);
    await checkWorkspaceNavigation(teacher, "Teacher", "Overview");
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
    const studentLive = student.getByRole("region", { name: "Live sessions", exact: true });
    await studentLive.getByRole("heading", { name: "Fractions discussion" }).waitFor();
    assert.equal(await link(studentLive, "Open meeting link").getAttribute("href"), meetingUrl);
    const learn = await caller(student);
    const own = await learn("get", `/me/classes/${firstId}`, 200);
    assert.equal(own.assessments[0].points, 8);
    assert.deepEqual(own.attendance, [{ day, status: "present" }]);
    assert.ok(!JSON.stringify(own).includes(peer.id));
    assert.ok(!Object.hasOwn(own, "students"));
    await learn("get", `/me/classes/${second}`, 404);
    await learn("get", `/me/classes/${second}/sessions`, 404);
    await learn("get", `/me/classes/${firstId}/sessions`, 200);
    await learn("post", schedule, 403, sessionDraft);
    await learn("get", classroom, 403);
    await learn("get", "/teacher/overview", 403);

    await teacher.goto(`${origin}${classroom}/live-sessions`);
    await teacher.getByText("Cancel session", { exact: true }).click();
    await button(teacher, "Confirm cancellation").click();
    await teacher.getByText("Live session cancelled.", { exact: true }).waitFor();
    await student.reload();
    await studentLive.getByText("Cancelled", { exact: true }).waitFor();
    assert.equal(await link(studentLive, "Open meeting link").count(), 0);
    assert.equal((await learn("get", `/me/classes/${firstId}/sessions`, 200))[0].meetingUrl, null);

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
    await teach("post", schedule, 404, sessionDraft);
    assert.ok(!(await teach("get", "/teacher/overview", 200)).classes.some(({ id }) => id === firstId));
    await teach("put", `${mark}/${learner.id}`, 404, { points: 9 });
    assert.equal((await teachReplacement("get", classroom, 200)).assessments[0].marks.length, 2);

    await button(admin, `Remove ${learner.name} from class`).click();
    await admin.getByText("Student removed.", { exact: true }).waitFor();
    await learn("get", `/me/classes/${firstId}`, 404);
    await learn("get", `/me/classes/${firstId}/sessions`, 404);
    await teachReplacement("put", `${mark}/${learner.id}`, 404, { points: 9 });
    const updated = await teachReplacement("get", `${classroom}?day=${day}`, 200);
    assert.deepEqual(updated.students, [{ id: peer.id, name: peer.name }]);
    assert.deepEqual(updated.assessments[0].marks, [{ studentId: peer.id, points: 4 }]);
    assert.deepEqual(updated.attendance, []);

    await profile.click();
    await button(accountMenu, "Sign out").click();
    await teacher.waitForURL("**/login");
    assert.equal((await teacher.request.get(`${api}/teacher/classes`)).status(), 401);
  } finally {
    await browser.close();
  }
});
