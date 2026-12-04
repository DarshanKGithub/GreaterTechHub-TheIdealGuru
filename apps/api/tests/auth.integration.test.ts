import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import type { ServiceOffering, ServiceOfferingDraft, ServiceOrder, ServiceRequest } from "@tig/contracts";
import postgres from "postgres";
import { Secret, TOTP } from "otpauth";
import request, { type Response, type Test } from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { closeDatabase, db, migrateDatabase, newId, openDatabase } from "../src/db/database.js";
import { digest, newToken } from "../src/modules/auth/credentials.js";
import { bootstrapSuperAdmin } from "../src/modules/auth/roles.js";
import { loadExamBank, parseExamBank } from "../src/modules/membership-exams/bank.js";
import { publishExamVersions } from "../src/modules/membership-exams/models.js";
import type { CheckoutOptions, GatewayPayment } from "../src/modules/checkout/razorpay.js";
import { RazorpayFixture } from "./razorpay-fixture.js";

const uri = process.env.TEST_DATABASE_URL;
const origin = "https://portal.example.test";
const password = "a test password with spaces";
const identity = { name: "Test account", mobile: "+91 98765 43210", dateOfBirth: "2005-08-15" };
const registration = {
  ...identity, password, fatherName: "Parent One", motherName: "Parent Two", address: "10 Example Street",
  schoolName: "Example School", alternateMobile: "09876-54321",
};
const messages = new Map<string, string>();
const exams = loadExamBank(undefined, false);
const published = parseExamBank(exams.map(({ category, version, durationMinutes, questions }) => ({
  category, version, durationMinutes, questions,
})), false);
const gateway = new RazorpayFixture();
const checkout: CheckoutOptions = {
  keyId: "rzp_test_fixture", keySecret: "fake key secret", webhookSecret: "fake webhook secret", mode: "test", gateway,
};
const app = createApp(() => "connected", {
  origin, accessKey: randomBytes(32), mfaKey: randomBytes(32),
  sendEmail: async (email, purpose, token) => { messages.set(`${email}:${purpose}`, token); },
}, [...exams, ...published], checkout);

function mutate(test: Test, csrf: string, body?: object) {
  test.set("Origin", origin).set("X-CSRF-Token", csrf);
  return body ? test.send(body) : test;
}

function responseCookie(response: Response, name: string) {
  const headers = response.headers["set-cookie"] as unknown as string[];
  const line = headers.find((header) => header.startsWith(`__Host-tig_${name}=`));
  if (!line) throw new Error(`Missing ${name} cookie`);
  expect(line).toMatch(/; HttpOnly; Secure; SameSite=Strict$/);
  return line.split(";")[0];
}

async function browser() {
  // Supertest uses HTTP, so carry secure cookies explicitly instead of using its cookie jar.
  const csrfResponse = await request(app).get("/api/v1/auth/csrf").expect(200);
  const state = new Map([["csrf", responseCookie(csrfResponse, "csrf")]]);
  async function send(method: "get" | "post" | "patch" | "put" | "delete", path: string, status: number, body?: object) {
    const test = request(app)[method](`/api/v1${path}`).set("Cookie", [...state.values()].join("; "));
    const response = await (method === "get" ? test : mutate(test, csrfResponse.body.data.token, body)).expect(status);
    const header = response.headers["set-cookie"];
    const headers: string[] = Array.isArray(header) ? header : header ? [header] : [];
    for (const line of headers) {
      const name = line.match(/^__Host-tig_(\w+)=/)?.[1];
      if (!name) continue;
      if (line.startsWith(`__Host-tig_${name}=;`)) state.delete(name);
      else state.set(name, line.split(";")[0]);
    }
    return response;
  }
  return { send, csrf: csrfResponse.body.data.token as string, state };
}

async function register(email: string) {
  const client = await browser();
  await client.send("post", "/auth/register", 202, { email, ...registration });
  const token = messages.get(`${email}:verify`);
  expect(token).toBeTruthy();
  await client.send("post", "/auth/verify", 200, { token, password });
  await client.send("post", "/auth/verify", 400, { token, password });
  await client.send("post", "/auth/login", 200, { email, password, ...identity });
  return client;
}

async function enroll(client: Awaited<ReturnType<typeof browser>>) {
  const setup = await client.send("post", "/me/mfa/setup", 200, { password });
  const totp = new TOTP({ secret: Secret.fromBase32(setup.body.data.secret) });
  const code = totp.generate({ timestamp: Date.now() - 30_000 });
  await client.send("post", "/me/mfa/enable", 200, { code });
  await client.send("get", "/me", 401);
  return totp;
}

async function gradedAttempt(client: Awaited<ReturnType<typeof browser>>, exam: (typeof exams)[number]) {
  const { body } = await client.send("post", `/exams/${exam.id}/attempts`, 200);
  const id = body.data.id as string;
  const answers = exam.questions.slice(0, 48).map(({ id, correctOptionId }) => ({ questionId: id, optionId: correctOptionId }));
  await client.send("patch", `/attempts/${id}/answers`, 200, { answers, revision: 0 });
  await client.send("post", `/attempts/${id}/submit`, 200, { revision: 1 });
  return id;
}

function sendWebhook(eventId: string, event: string, payment: GatewayPayment,
  extra: Record<string, { entity: object }> = {}, validSignature = true, timestamp = 1700000000) {
  const body = JSON.stringify({ event, created_at: timestamp, payload: { payment: { entity: payment }, ...extra } }, null, 2);
  const signature = createHmac("sha256", validSignature ? checkout.webhookSecret : "wrong secret").update(body).digest("hex");
  return request(app).post("/api/v1/webhooks/razorpay").set("Content-Type", "application/json")
    .set("X-Razorpay-Event-Id", eventId).set("X-Razorpay-Signature", signature).send(body);
}

async function payMembership(client: Awaited<ReturnType<typeof browser>>, eventId: string) {
  const attemptId = await gradedAttempt(client, published[0]);
  const quote = (await client.send("post", "/quotes", 200, { attemptId })).body.data;
  const order = (await client.send("post", "/orders", 200, { quoteId: quote.id })).body.data;
  const payment = (await client.send("post", `/orders/${order.id}/payment`, 200)).body.data;
  await sendWebhook(eventId, "payment.captured", gateway.capture(payment.orderId)).expect(204);
}

describe.skipIf(!uri)("authenticated workflows against PostgreSQL", () => {
  const schema = `tig_auth_test_${randomBytes(8).toString("hex")}`;
  const control = uri ? postgres(uri, { max: 1, connect_timeout: 5, onnotice: () => {} }) : undefined;
  let created = false;

  beforeAll(async () => {
    await control!`CREATE SCHEMA ${control!(schema)}`;
    created = true;
    openDatabase(uri!, schema);
    await migrateDatabase();
    await publishExamVersions([...exams, ...published]);
  }, 20_000);

  afterAll(async () => {
    await closeDatabase();
    try {
      if (control && created) await control`DROP SCHEMA ${control(schema)} CASCADE`;
    } finally {
      await control?.end();
    }
  });

  it("requires first-time Super Admin enrollment and consumes recovery codes only once", async () => {
    const address = "enrollment-operator@example.test";
    const operator = await register(address);
    const enrollment = "/auth/mfa/enrollment";
    await operator.send("post", enrollment, 401);
    await bootstrapSuperAdmin(address, { enrollAtLogin: true });
    await operator.send("get", "/admin/super-admin/reports", 401);
    const login = await operator.send("post", "/auth/login", 200, { ...identity, email: address, password });
    expect(login.body.data).toEqual({ status: "mfa_enrollment_required" });
    expect(operator.state.has("access")).toBe(false);
    expect(operator.state.has("refresh")).toBe(false);
    await operator.send("get", "/admin/super-admin/reports", 401);
    await operator.send("post", "/auth/refresh", 401);
    const setup = await operator.send("post", enrollment, 200);
    expect(setup.headers["cache-control"]).toBe("no-store");
    expect(setup.body.data.qrCode).toMatch(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/);
    const secret = setup.body.data.secret as string;
    const totp = new TOTP({ secret: Secret.fromBase32(secret) });
    const code = totp.generate({ timestamp: Date.now() - 30_000 });
    await operator.send("post", "/auth/mfa/verify", 401, { code });
    await operator.send("post", "/auth/mfa/recover", 401, { code: "0".repeat(32) });
    const enrolled = await operator.send("post", `${enrollment}/confirm`, 200, { code });
    const codes = enrolled.body.data.recoveryCodes as string[];
    expect(new Set(codes).size).toBe(8);
    const stored = await db()`SELECT mfa_secret, privileged_mfa_enrollment FROM users WHERE email = ${address}`;
    expect(stored[0].mfaSecret).not.toBe(secret);
    expect(stored[0].privilegedMfaEnrollment).toBe(false);
    const hashes = await db()`SELECT code_hash FROM mfa_recovery_codes WHERE user_id = (SELECT _id FROM users WHERE email = ${address})`;
    expect(hashes.map(({ codeHash }) => codeHash)).toEqual(expect.arrayContaining(
      codes.map((value) => createHash("sha256").update(value).digest("hex"))));
    await operator.send("get", "/admin/super-admin/reports", 200);
    await operator.send("post", enrollment, 401);
    await operator.send("post", "/auth/logout", 204);
    const subsequent = await operator.send("post", "/auth/login", 200, { ...identity, email: address, password });
    expect(subsequent.body.data).toEqual({ status: "mfa_required" });
    await operator.send("post", enrollment, 401);
    await operator.send("post", "/auth/mfa/verify", 400, { code });
    await operator.send("post", "/auth/mfa/recover", 200, { code: codes[0] });
    await operator.send("get", "/admin/super-admin/reports", 200);
    await operator.send("post", "/auth/logout", 204);
    await operator.send("post", "/auth/login", 200, { ...identity, email: address, password });
    await operator.send("post", "/auth/mfa/recover", 400, { code: codes[0] });
    await operator.send("get", "/admin/super-admin/reports", 401);
    const currentCode = totp.generate();
    await operator.send("post", "/auth/mfa/verify", 200, { code: currentCode });
    const audit = await db()`SELECT action FROM mfa_audit WHERE user_id = (SELECT _id FROM users WHERE email = ${address})`;
    expect(audit.map(({ action }) => action).sort()).toEqual(["privileged.enrolled", "recovery.used"]);
    const nextPassword = "a newly changed privileged password";
    await operator.send("post", "/me/password", 400, { currentPassword: password, password: nextPassword });
    await operator.send("post", "/me/password", 409, { currentPassword: password, password: nextPassword, code: currentCode });
    const fresh = totp.generate({ timestamp: Date.now() + 30_000 });
    await operator.send("post", "/me/password", 204, { currentPassword: password, password: nextPassword, code: fresh });
    expect((await operator.send("post", "/auth/login", 200, { ...identity, email: address, password: nextPassword })).body.data.status)
      .toBe("mfa_required");
  }, 15_000);

  it("lets an account revoke another active session and protects sessions owned by a different account", async () => {
    const email = "session-owner@example.test";
    const primary = await register(email);
    const secondary = await browser();
    const stranger = await register("session-stranger@example.test");
    await secondary.send("post", "/auth/login", 200, { ...identity, email, password });
    const { body } = await primary.send("get", "/me/sessions", 200);
    expect(body.data).toHaveLength(2);
    const [current, remote] = body.data;
    expect(current.current).toBe(true);
    expect(remote.current).toBe(false);
    expect(remote).not.toHaveProperty("refreshHash");
    await primary.send("delete", `/me/sessions/${current.id}`, 409);
    await stranger.send("delete", `/me/sessions/${remote.id}`, 404);
    await primary.send("delete", `/me/sessions/${remote.id}`, 204);
    await secondary.send("get", "/me", 401);
    await secondary.send("post", "/auth/refresh", 401);
    expect((await primary.send("get", "/me/sessions", 200)).body.data).toHaveLength(1);
    await secondary.send("post", "/auth/login", 200, { ...identity, email, password });
    const replacement = "a distinct replacement password";
    await primary.send("post", "/me/password", 401, { currentPassword: "wrong password", password: replacement });
    await primary.send("post", "/me/password", 204, { currentPassword: password, password: replacement });
    await secondary.send("get", "/me", 401);
    await secondary.send("post", "/auth/refresh", 401);
    await primary.send("post", "/auth/login", 401, { ...identity, email, password });
    await primary.send("post", "/auth/login", 200, { ...identity, email, password: replacement });
  });

  it("keeps support conversations private and notifies the owner of public staff updates", async () => {
    const customer = await register("support-owner@example.test");
    const other = await register("support-other@example.test");
    const operatorEmail = "support-operator@example.test";
    const operator = await register(operatorEmail);
    const totp = await enroll(operator);
    await bootstrapSuperAdmin(operatorEmail);
    await operator.send("post", "/auth/login", 200, { ...identity, email: operatorEmail, password });
    await operator.send("post", "/auth/mfa/verify", 200, { code: totp.generate() });

    const collection = "/support/tickets";
    const adminQueue = "/admin/support/tickets";
    const draft = { subject: "Help with my learning account", category: "learning", body: "I need help.",
      requestKey: randomUUID() };
    const created = await customer.send("post", collection, 200, draft);
    const id = created.body.data.id as string;
    const path = `${collection}/${id}`;
    const staffPath = `${adminQueue}/${id}`;
    const repeated = await customer.send("post", collection, 200, draft);
    expect(repeated.body.data.id).toBe(id);
    await customer.send("post", collection, 409, { ...draft, body: "Another question" });
    await customer.send("get", adminQueue, 403);
    await other.send("get", path, 404);
    await other.send("post", `${path}/actions`, 404, { action: "reply", body: "Wrong owner" });
    await customer.send("post", `${path}/actions`, 403, { action: "note", body: "Invalid note" });
    await customer.send("post", `${path}/actions`, 403, { action: "resolve" });

    await request(app).post(`/api/v1${staffPath}/actions`).set("Cookie", [...operator.state.values()].join("; "))
      .send({ action: "note", body: "No CSRF token" }).expect(403);
    await operator.send("post", `${staffPath}/actions`, 422,
      { action: "assign", email: "support-owner@example.test", priority: "high" });
    await operator.send("post", `${staffPath}/actions`, 204, { action: "assign", email: operatorEmail, priority: "high" });
    await operator.send("post", `${staffPath}/actions`, 204, { action: "note", body: "Internal handoff" });
    const firstPage = await customer.send("get", "/me/notifications", 200);
    expect(firstPage.body.data.unread).toBe(0);

    await operator.send("post", `${staffPath}/actions`, 204, { action: "reply", body: "Please check your settings." });
    const staff = await operator.send("get", staffPath, 200);
    expect(staff.body.data.ticket).toMatchObject({ assigneeEmail: operatorEmail, priority: "high" });
    expect(staff.body.data.messages.map(({ kind }: { kind: string }) => kind)).toEqual(["message", "note", "message"]);
    const owner = await customer.send("get", path, 200);
    expect(owner.headers["cache-control"]).toBe("private, no-store");
    expect(owner.body.data.ticket).not.toHaveProperty("assigneeEmail");
    expect(owner.body.data.messages.map(({ body }: { body: string }) => body)).toEqual(["I need help.", "Please check your settings."]);

    await operator.send("post", `${staffPath}/actions`, 204, { action: "resolve" });
    await operator.send("post", `${staffPath}/actions`, 204, { action: "resolve" });
    await customer.send("post", `${path}/actions`, 409, { action: "reply", body: "It still needs attention." });
    await customer.send("post", `${path}/actions`, 204, { action: "reopen" });
    await customer.send("post", `${path}/actions`, 204, { action: "reply", body: "It still needs attention." });

    const notifications = await customer.send("get", "/me/notifications", 200);
    expect(notifications.body.data.unread).toBe(2);
    expect(notifications.body.data.notifications.every((item: { supportTicketId: string }) => item.supportTicketId === id)).toBe(true);
    const read = `/me/notifications/${notifications.body.data.notifications[0].id}/read`;
    await other.send("post", read, 404);
    await customer.send("post", read, 204);
    await customer.send("post", read, 204);
    expect((await customer.send("get", "/me/notifications", 200)).body.data.unread).toBe(1);
    await customer.send("post", "/me/notifications/read-all", 204);
    expect((await customer.send("get", "/me/notifications", 200)).body.data.unread).toBe(0);
    const preferences = "/me/notifications/preferences";
    expect((await customer.send("get", preferences, 200)).body.data).toEqual({ support: true, membership: true });
    await request(app).put(`/api/v1${preferences}`).set("Cookie", [...customer.state.values()].join("; "))
      .send({ support: false, membership: true }).expect(403);
    await customer.send("put", preferences, 400, { support: false, membership: true, security: false });
    expect((await customer.send("put", preferences, 200, { support: false, membership: true })).body.data.support).toBe(false);
    expect((await other.send("get", preferences, 200)).body.data.support).toBe(true);
    await operator.send("post", `${staffPath}/actions`, 204, { action: "reply", body: "A muted update." });
    const muted = (await customer.send("get", "/me/notifications", 200)).body.data;
    expect(muted.notifications).toHaveLength(2);
    expect(muted.unread).toBe(0);
    await customer.send("put", preferences, 200, { support: true, membership: true });
    await operator.send("post", `${staffPath}/actions`, 204, { action: "reply", body: "Notifications resumed." });
    expect((await customer.send("get", "/me/notifications", 200)).body.data.unread).toBe(1);
    const queue = await operator.send("get", `${adminQueue}?status=open`, 200);
    expect(queue.body.data.tickets).toEqual(expect.arrayContaining([expect.objectContaining({ id, status: "open" })]));
  }, 15_000);

  it("verifies the registered password and requires matching sign-in details for new accounts", async () => {
    const client = await browser();
    const email = "registration-details@example.test";
    await client.send("post", "/auth/register", 400, { ...registration, email, dateOfBirth: "2005-02-29" });
    await client.send("post", "/auth/register", 202, { ...registration, email });
    const token = messages.get(`${email}:verify`);
    expect(token).toBeTruthy();
    await client.send("post", "/auth/login", 401, { ...identity, email, password });
    await client.send("post", "/auth/verify", 400, { token, password: "a different test password" });
    await client.send("post", "/auth/verify", 200, { token, password });
    await client.send("post", "/auth/register", 202, { ...registration, email, name: "Replacement name" });
    const [saved] = await db()`SELECT name, father_name, mother_name, mobile, address, school_name, alternate_mobile, password_hash
      FROM users WHERE email = ${email}`;
    expect(saved).toMatchObject({
      name: identity.name, fatherName: registration.fatherName, motherName: registration.motherName, address: registration.address,
      schoolName: registration.schoolName, mobile: "+919876543210", alternateMobile: "0987654321",
    });
    expect(saved.passwordHash).toMatch(/^argon2id-v1:/);
    await client.send("post", "/auth/login", 401, { email, password });
    for (const mismatched of [{ name: "Other Student" }, { mobile: "5555555555" }, { dateOfBirth: "2005-08-16" }]) {
      await client.send("post", "/auth/login", 401, { ...identity, email, password, ...mismatched });
    }
    await client.send("post", "/auth/login", 200, { ...identity, email, password, name: "test account", mobile: "+919876543210" });
  });

  it("honors an older email verification link and allows email and password sign-in for that account", async () => {
    const email = "legacy-registration@example.test";
    const token = newToken();
    await db()`INSERT INTO users (_id, email, verification_hash, verification_expires_at)
      VALUES (${newId()}, ${email}, ${digest(token)}, now() + interval '1 hour')`;
    const client = await browser();
    await client.send("post", "/auth/verify", 200, { token, name: "Older Account", password });
    await client.send("post", "/auth/login", 200, { email, password });
  });

  it("requires CSRF, verifies accounts, rotates refresh cookies, and invalidates sessions on reset and logout", async () => {
    const email = "case@example.test";
    await request(app).post("/api/v1/auth/register").send({ email })
      .expect(403).expect(({ body }) => expect(body.error.code).toBe("CSRF_REJECTED"));

    const client = await register(email);
    await request(app).patch("/api/v1/me")
      .set("Cookie", [...client.state.values()].join("; "))
      .set("X-CSRF-Token", client.csrf).set("Origin", "https://unrelated.example.test")
      .send({ name: "Wrong origin" }).expect(403);
    const profile = await client.send("get", "/me", 200);
    expect(profile.body.data).toMatchObject({ email, roles: ["student"], mfaEnabled: false });
    expect(Object.keys(profile.body.data).sort()).toEqual(["email", "id", "mfaEnabled", "name", "roles"]);
    expect(responseCookie(await client.send("post", "/auth/login", 200, { ...identity, email: email.toUpperCase(), password }), "access"))
      .toMatch(/^__Host-tig_access=.+\..+\..+$/);
    await client.send("patch", "/me", 400, { name: "Changed", roles: ["admin"] });
    await client.send("patch", "/me", 200, { name: "Changed" });
    await client.send("get", "/admin/access", 403);

    const previous = client.state.get("refresh")!;
    await client.send("post", "/auth/refresh", 200);
    expect(client.state.get("refresh")).not.toBe(previous);
    await mutate(request(app).post("/api/v1/auth/refresh").set("Cookie",
      `${client.state.get("csrf")}; ${previous}`), client.csrf)
      .expect(409).expect(({ body }) => expect(body.error.code).toBe("REFRESH_IN_PROGRESS"));
    await client.send("get", "/me", 200);

    const persistedCookies = [...client.state.values()].join("; ");
    await client.send("post", "/auth/forgot-password", 202, { email });
    const token = messages.get(`${email}:reset`);
    expect(token).toBeTruthy();
    const newPassword = "a distinct and long test password";
    await client.send("post", "/auth/reset-password", 200, { token, password: newPassword });
    await request(app).get("/api/v1/me").set("Cookie", persistedCookies).expect(401);
    await client.send("post", "/auth/refresh", 401);
    await client.send("post", "/auth/reset-password", 400, { token, password });
    await client.send("post", "/auth/login", 401, { ...identity, name: "Changed", email, password });
    await client.send("post", "/auth/login", 200, { ...identity, name: "Changed", email, password: newPassword });
    const beforeLogout = [...client.state.values()].join("; ");
    await client.send("post", "/auth/logout", 204);
    await request(app).get("/api/v1/me").set("Cookie", beforeLogout).expect(401);
  });

  it("requires MFA for staff, enforces role boundaries, and commits a role change with its audit record", async () => {
    const actorEmail = "operator@example.test";
    const targetEmail = "target@example.test";
    const operator = await register(actorEmail);
    const target = await register(targetEmail);
    await expect(bootstrapSuperAdmin(actorEmail)).rejects.toMatchObject({ code: "MFA_ENROLLMENT_REQUIRED" });
    const operatorTotp = await enroll(operator);
    await bootstrapSuperAdmin(actorEmail);

    const login = await operator.send("post", "/auth/login", 200, { ...identity, email: actorEmail, password });
    expect(login.body.data).toEqual({ status: "mfa_required" });
    await operator.send("get", "/admin/access", 401);
    await operator.send("get", "/admin/super-admin/reports", 401);
    const code = operatorTotp.generate();
    await operator.send("post", "/auth/mfa/verify", 200, { code });
    await operator.send("get", "/admin/access", 200);
    const superAdminReport = await operator.send("get", "/admin/super-admin/reports?mode=test&days=7", 200);
    expect(superAdminReport.body.data).toMatchObject({ mode: "test", days: 7 });
    expect(superAdminReport.headers["cache-control"]).toBe("private, no-store");
    const lookedUp = await operator.send("post", "/admin/users/lookup", 200, { email: targetEmail });
    const rolePath = `/admin/users/${lookedUp.body.data.id}/roles`;
    await target.send("patch", rolePath, 403, { roles: ["admin"] });
    await operator.send("patch", rolePath, 400, { roles: ["super_admin"] });
    await operator.send("patch", rolePath, 409, { roles: ["admin"] });

    const targetTotp = await enroll(target);
    await target.send("post", "/auth/login", 200, { ...identity, email: targetEmail, password });
    await target.send("post", "/auth/mfa/verify", 200, { code: targetTotp.generate() });
    await operator.send("patch", rolePath, 200, { roles: ["admin"] });
    await target.send("get", "/me", 401);
    await target.send("post", "/auth/refresh", 401);
    await target.send("post", "/auth/login", 200, { ...identity, email: targetEmail, password });
    await target.send("post", "/auth/mfa/verify", 200, { code: targetTotp.generate({ timestamp: Date.now() + 30_000 }) });
    const admin = await target.send("get", "/admin/access", 200);
    expect(admin.body.data.canManageRoles).toBe(false);
    await target.send("get", "/admin/reports", 200);
    await target.send("get", "/admin/super-admin/reports", 403);
    await target.send("get", "/admin/super-admin/operations", 403);
    const managedContent = "/admin/super-admin/content/announcements";
    const publicContent = "/content/homepage-announcements";
    await target.send("get", managedContent, 403);
    await target.send("post", managedContent, 403, { title: "Restricted", body: "Restricted content" });
    await request(app).post(`/api/v1${managedContent}`).set("Cookie", [...operator.state.values()].join("; "))
      .send({ title: "Missing CSRF", body: "Denied" }).expect(403);
    const announcement = (await operator.send("post", managedContent, 201, { title: "Release notice", body: "Draft body" })).body.data;
    const path = `${managedContent}/${announcement.id}`;
    const visitor = await request(app).get(`/api/v1${publicContent}`).expect(200);
    expect(visitor.body.data).toEqual([]);
    const published = (await operator.send("patch", path, 200, { action: "publish", revision: announcement.revision })).body.data;
    await operator.send("patch", path, 409, { action: "unpublish", revision: announcement.revision });
    const publicPage = (await request(app).get(`/api/v1${publicContent}`).expect(200)).body.data;
    expect(publicPage).toEqual([published.published]);
    expect(Object.keys(publicPage[0]).sort()).toEqual(["body", "id", "publishedAt", "title"]);
    await operator.send("patch", path, 200, { action: "unpublish", revision: published.revision });

    const eventsEndpoint = "/admin/super-admin/content/events";
    const homepageEvents = "/content/homepage-events";
    const eventDraft = { title: "Career workshop", body: "Reserve a seat", event: { date: "2099-09-10", location: "Online" } };
    await target.send("post", eventsEndpoint, 403, eventDraft);
    await operator.send("post", eventsEndpoint, 400, { ...eventDraft, event: { ...eventDraft.event, date: "2099-02-29" } });
    const event = (await operator.send("post", eventsEndpoint, 201, eventDraft)).body.data;
    const eventPath = `${eventsEndpoint}/${event.id}`;
    await operator.send("patch", `${managedContent}/${event.id}`, 404, { action: "publish", revision: event.revision });
    expect((await operator.send("get", homepageEvents, 200)).body.data).toEqual([]);
    const liveEvent = (await operator.send("patch", eventPath, 200, { action: "publish", revision: event.revision })).body.data;
    const eventEdit = { ...eventDraft, event: { ...eventDraft.event, location: "Main hall" } };
    const editedEvent = (await operator.send("patch", eventPath, 200, { ...eventEdit, action: "save", revision: liveEvent.revision })).body.data;
    expect((await operator.send("get", homepageEvents, 200)).body.data).toEqual([liveEvent.published]);
    expect((await operator.send("get", publicContent, 200)).body.data).toEqual([]);
    await operator.send("patch", eventPath, 200, { action: "unpublish", revision: editedEvent.revision });
    expect((await operator.send("get", homepageEvents, 200)).body.data).toEqual([]);

    const teacherEndpoint = "/admin/users/teachers";
    const teacherInput = { email: "teacher-invite@example.test", name: "Example Teacher" };
    await target.send("post", teacherEndpoint, 403, teacherInput);
    await operator.send("post", teacherEndpoint, 409, { ...teacherInput, email: targetEmail });
    await operator.send("post", teacherEndpoint, 201, teacherInput);
    const firstInvite = messages.get(`${teacherInput.email}:teacher_invite`);
    expect(firstInvite).toBeTruthy();
    const invited = await browser();
    await invited.send("post", "/auth/register", 202, { ...registration, email: teacherInput.email });
    expect(messages.has(`${teacherInput.email}:verify`)).toBe(false);
    await operator.send("post", teacherEndpoint, 200, teacherInput);
    const token = messages.get(`${teacherInput.email}:teacher_invite`);
    expect(token).toBeTruthy();
    expect(token).not.toEqual(firstInvite);
    const teacherDetails = { mobile: identity.mobile, dateOfBirth: identity.dateOfBirth };
    await invited.send("post", "/auth/verify", 400, { token: firstInvite, password, ...teacherDetails });
    await invited.send("post", "/auth/verify", 400, { token, password, name: "Other Name" });
    await invited.send("post", "/auth/verify", 200, { token, password, ...teacherDetails });
    await operator.send("post", teacherEndpoint, 409, teacherInput);
    const teacherLogin = await invited.send("post", "/auth/login", 200, { ...teacherInput, ...teacherDetails, password });
    expect(teacherLogin.body.data.account).toMatchObject({ ...teacherInput, roles: ["teacher"] });
    expect((await invited.send("get", "/me/onboarding", 200)).body.data).toMatchObject({ step: "dashboard", workspace: "teacher" });

    await target.send("get", "/ADMIN/super-admin/operations/export?view=daily", 403);
    await target.send("get", "/ADMIN/super-admin/reports/", 403);
    await target.send("put", "/admin/super-admin/exam-intake/school", 403, { accepting: false });
    await target.send("get", "/admin/users", 200);
    await target.send("get", "/admin/role-audit", 403);
    await target.send("patch", rolePath, 403, { roles: ["admin"] });

    const audit = await operator.send("get", "/admin/role-audit", 200);
    expect(audit.body.data).toEqual(expect.arrayContaining([
      expect.objectContaining({ action: "roles.changed", before: ["student"], after: ["admin"] }),
      expect.objectContaining({ action: "teacher.invited", before: [], after: ["teacher"] }),
    ]));
    expect((await db()`SELECT count(*) FROM role_audit WHERE action = 'roles.changed'`)[0].count).toBe(1);

    const [operatorDoc] = await db()`SELECT mfa_secret FROM users WHERE email = ${actorEmail}`;
    expect(operatorDoc.mfaSecret).not.toContain(operatorTotp.secret.base32);
    await operator.send("post", "/auth/login", 200, { ...identity, email: actorEmail, password });
    await operator.send("post", "/auth/mfa/verify", 400, { code });
  });

  it("audits Super Admin exam intake changes and preserves already-started attempts", async () => {
    const operatorEmail = "intake-operator@example.test";
    const operator = await register(operatorEmail);
    const totp = await enroll(operator);
    await bootstrapSuperAdmin(operatorEmail);
    await operator.send("post", "/auth/login", 200, { ...identity, email: operatorEmail, password });
    const endpoint = "/admin/super-admin/exam-intake";
    await operator.send("get", endpoint, 401);
    await operator.send("post", "/auth/mfa/verify", 200, { code: totp.generate() });

    const continuing = await register("intake-continuing@example.test");
    const newStudent = await register("intake-new@example.test");
    const school = published.find((exam) => exam.category === "school")!;
    const route = `/exams/${school.id}/attempts`;
    const original = (await continuing.send("post", route, 200)).body.data;
    await newStudent.send("put", `${endpoint}/school`, 403, { accepting: false });
    const paused = (await operator.send("put", `${endpoint}/school`, 200, { accepting: false })).body.data;
    expect(paused.tracks).toContainEqual({ category: "school", accepting: false });
    expect(paused.changes).toHaveLength(1);
    expect((await operator.send("put", `${endpoint}/school`, 200, { accepting: false })).body.data.changes).toHaveLength(1);
    expect((await newStudent.send("get", "/exams", 200)).body.data.exams).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: school.id, acceptingNewAttempts: false }),
      expect.objectContaining({ category: "college", practice: false }),
    ]));
    expect((await newStudent.send("post", route, 409)).body.error.code).toBe("EXAM_INTAKE_PAUSED");
    expect((await continuing.send("post", route, 200)).body.data.id).toBe(original.id);
    await continuing.send("post", `/attempts/${original.id}/submit`, 200, { revision: 0 });
    await continuing.send("post", "/quotes", 200, { attemptId: original.id });
    const reopened = (await operator.send("put", `${endpoint}/school`, 200, { accepting: true })).body.data;
    expect(reopened.changes.map(({ accepting }: { accepting: boolean }) => accepting)).toEqual([true, false]);
    await newStudent.send("post", route, 200);
  });

  it("rejects expired links and rate-limits password attempts for an unknown account", async () => {
    const email = "limited@example.test";
    const client = await browser();
    await client.send("post", "/auth/register", 202, { email, ...registration });
    await db()`UPDATE users SET verification_expires_at = ${new Date(0)} WHERE email = ${email}`;
    await client.send("post", "/auth/verify", 400, {
      token: messages.get(`${email}:verify`), password,
    });
    await client.send("post", "/auth/forgot-password", 202, { email });
    expect(messages.has(`${email}:reset`)).toBe(false);

    const credentials = { email: "unknown@example.test", password };
    for (let attempt = 0; attempt < 10; attempt++) {
      await client.send("post", "/auth/login", 401, credentials);
    }
    const limited = await client.send("post", "/auth/login", 429, credentials);
    expect(limited.body.error.code).toBe("RATE_LIMITED");
    expect(Number(limited.headers["retry-after"])).toBeGreaterThan(0);
  });

  it("opens one versioned attempt, saves owned answers, and grades concurrent submissions once", async () => {
    const student = await register("exam-student@example.test");
    const other = await register("exam-other@example.test");
    await request(app).get("/api/v1/plans").expect(200).expect(({ body }) => {
      expect(body.data.plans).toMatchObject([
        { category: "school", basePricePaise: 250_000 }, { category: "college", basePricePaise: 300_000 },
      ]);
    });
    await request(app).get("/api/v1/exams").expect(401);
    const exam = exams[0];
    const start = `/exams/${exam.id}/attempts`;
    const [first, retry] = await Promise.all([student.send("post", start, 200), student.send("post", start, 200)]);
    expect(first.body.data.id).toBe(retry.body.data.id);
    const path = `/attempts/${first.body.data.id}`;
    await expect(publishExamVersions([{ ...exam, durationMinutes: 60 }])).rejects.toThrow("Increment the exam version");
    const open = await student.send("get", path, 200);
    expect(open.body.data).toMatchObject({ status: "started", revision: 0, exam: { version: 1, durationMinutes: 45 } });
    expect(open.headers["cache-control"]).toBe("no-store");
    expect(open.body.data.questions).toHaveLength(50);
    expect(open.text).not.toContain("correctOptionId");
    await other.send("get", path, 404);
    await other.send("patch", `${path}/answers`, 404, { answers: [], revision: 0 });
    await other.send("post", `${path}/submit`, 404, { revision: 0 });
    await other.send("get", `${path}/result`, 404);
    await student.send("get", `${path}/result`, 409);

    const answers = exam.questions.slice(0, 48).map(({ id, correctOptionId }) => ({
      questionId: id, optionId: correctOptionId,
    }));
    await student.send("patch", `${path}/answers`, 400, {
      revision: 0, answers: [{ questionId: exam.questions[0].id, optionId: "invalid" }],
    });
    const saved = await student.send("patch", `${path}/answers`, 200, { revision: 0, answers });
    expect(saved.body.data).toMatchObject({ revision: 1, answers });
    await student.send("patch", `${path}/answers`, 200, { revision: 0, answers: [...answers].reverse() });
    await student.send("patch", `${path}/answers`, 409, { revision: 0, answers: [] });
    const restored = await student.send("get", path, 200);
    expect(restored.body.data.answers).toEqual(answers);
    await student.send("post", `${path}/submit`, 409, { revision: 0 });
    const [result, repeat] = await Promise.all([
      student.send("post", `${path}/submit`, 200, { revision: 1 }),
      student.send("post", `${path}/submit`, 200, { revision: 1 }),
    ]);
    expect(result.body.data).toEqual(repeat.body.data);
    expect(result.body.data).toMatchObject({
      practice: true, scorePercent: 96, minimumScorePercent: 95, discountPercent: 50,
      pricing: { category: "school", rulesVersion: 1, totalPaise: 125_000 },
    });
    expect((await student.send("get", `${path}/result`, 200)).body.data).toEqual(result.body.data);
    await student.send("patch", `${path}/answers`, 409, { revision: 1, answers: [] });

    const listing = await student.send("get", "/exams", 200);
    expect(listing.body.data.currentAttempts).toMatchObject([{ id: first.body.data.id, status: "graded" }]);
  });

  it("expires attempts on the server and rejects writes from ineligible roles", async () => {
    const email = "exam-expiry@example.test";
    const student = await register(email);
    const start = `/exams/${exams[1].id}/attempts`;
    const { body } = await student.send("post", start, 200);
    const id = body.data.id;
    await db()`UPDATE exam_attempts SET expires_at = ${new Date(0)} WHERE _id = ${id}`;
    const path = `/attempts/${id}`;
    const expired = await student.send("post", `${path}/submit`, 409, { revision: 0 });
    expect(expired.body.error.code).toBe("ATTEMPT_EXPIRED");
    await student.send("patch", `${path}/answers`, 409, { answers: [], revision: 0 });
    await student.send("get", `${path}/result`, 409);
    expect((await student.send("get", path, 200)).body.data).toMatchObject({ status: "expired" });
    expect((await student.send("post", start, 200)).body.data).toMatchObject({ id, status: "expired" });
    await db()`UPDATE users SET roles = ARRAY['teacher'] WHERE email = ${email}`;
    await student.send("post", start, 403);
    await student.send("get", path, 403);
  });

  it("locks exam pricing and activates once from a signed webhook, even after retries or a forged checkout callback", async () => {
    const student = await register("checkout-student@example.test");
    const other = await register("checkout-other@example.test");
    const practice = await gradedAttempt(student, exams[0]);
    await student.send("post", "/quotes", 409, { attemptId: practice });

    const attemptId = await gradedAttempt(student, published[0]);
    await other.send("post", "/quotes", 404, { attemptId });
    await student.send("post", "/quotes", 400, { attemptId, amount: 1 });
    const { body: { data: quote } } = await student.send("post", "/quotes", 200, { attemptId });
    expect(quote.pricing).toMatchObject({ scorePercent: 96, discountPercent: 50, totalPaise: 125_000 });
    await db()`UPDATE quotes SET expires_at = ${new Date(0)} WHERE _id = ${quote.id}`;
    await student.send("post", "/orders", 409, { quoteId: quote.id });
    await student.send("post", "/quotes", 200, { attemptId });
    await other.send("post", "/orders", 404, { quoteId: quote.id });
    const [first, retry] = await Promise.all([
      student.send("post", "/orders", 200, { quoteId: quote.id }),
      student.send("post", "/orders", 200, { quoteId: quote.id }),
    ]);
    const { id } = first.body.data;
    expect(id).toBe(retry.body.data.id);
    const path = `/orders/${id}`;
    await other.send("get", path, 404);
    await other.send("post", `${path}/payment`, 404);
    gateway.loseCreateResponse = true;
    const prepared = (await student.send("post", `${path}/payment`, 200)).body.data;
    expect(prepared).toMatchObject({ keyId: checkout.keyId, amountPaise: 125_000, currency: "INR" });
    expect((await student.send("post", `${path}/payment`, 200)).body.data.orderId).toBe(prepared.orderId);
    expect(await gateway.findOrders(first.body.data.orderNumber)).toHaveLength(1);

    const payment = gateway.capture(prepared.orderId);
    const confirmation = {
      razorpay_order_id: prepared.orderId, razorpay_payment_id: payment.id,
      razorpay_signature: createHmac("sha256", checkout.keySecret).update(`${prepared.orderId}|${payment.id}`).digest("hex"),
    };
    await student.send("post", `${path}/payment/verify`, 400, { ...confirmation, razorpay_signature: "0".repeat(64) });
    await student.send("post", `${path}/payment/verify`, 200, confirmation);
    await sendWebhook("failed-after-confirmation", "payment.failed", { ...payment, status: "failed", captured: false }).expect(204);
    expect((await student.send("get", path, 200)).body.data).toMatchObject({ status: "pending", paymentStatus: "verifying" });
    expect((await student.send("get", "/me/memberships", 200)).body.data).toEqual([]);
    await sendWebhook("bad-signature", "payment.captured", payment, {}, false).expect(400);
    await sendWebhook("wrong-amount", "payment.captured", { ...payment, amount: 1 }).expect(204);
    expect((await db()`SELECT disposition FROM webhook_events WHERE _id = 'test:wrong-amount'`)[0]).toMatchObject({ disposition: "mismatch" });
    expect((await db()`SELECT count(*) FROM memberships WHERE order_id = ${id}`)[0].count).toBe(0);

    await Promise.all([
      sendWebhook("captured", "payment.captured", payment).expect(204),
      sendWebhook("captured", "payment.captured", payment).expect(204),
    ]);
    await sendWebhook("late-failed", "payment.failed", { ...payment, status: "failed", captured: false }).expect(204);
    const order = (await student.send("get", path, 200)).body.data;
    expect(order).toMatchObject({ status: "fulfilled", paymentStatus: "captured", receipt: { paymentId: payment.id } });
    const member = (await student.send("get", "/me/memberships", 200)).body.data;
    expect(member).toHaveLength(1);
    expect(member[0]).toMatchObject({ orderId: id, status: "active", mode: "test", pricing: { totalPaise: 125_000 } });
    expect((await db()`SELECT count(*) FROM webhook_events WHERE _id = 'test:captured'`)[0].count).toBe(1);
  });

  it("reconciles a missed capture, records disputes, and cancels access only after a full refund", async () => {
    const student = await register("checkout-refund@example.test");
    const attemptId = await gradedAttempt(student, published[1]);
    const quote = (await student.send("post", "/quotes", 200, { attemptId })).body.data;
    const { id } = (await student.send("post", "/orders", 200, { quoteId: quote.id })).body.data;
    const path = `/orders/${id}`;
    const { orderId } = (await student.send("post", `${path}/payment`, 200)).body.data;
    const payment = gateway.capture(orderId);
    await student.send("post", `${path}/payment/reconcile`, 200);
    const order = (await student.send("get", path, 200)).body.data;
    expect(order).toMatchObject({ status: "fulfilled", pricing: { totalPaise: 150_000 } });
    await student.send("post", `${path}/refund-requests`, 200, { reason: "Please review this purchase." });
    await student.send("get", "/finance/payment-review", 403);

    const dispute = { id: "disp_fixture1", payment_id: payment.id, currency: "INR" };
    await sendWebhook("dispute-won", "payment.dispute.won", payment, { dispute: { entity: { ...dispute, status: "won" } } }, true, 1700000002).expect(204);
    await sendWebhook("dispute-open-late", "payment.dispute.created", payment, { dispute: { entity: { ...dispute, status: "open" } } }, true, 1700000001).expect(204);
    expect((await student.send("get", path, 200)).body.data.disputeStatus).toBe("won");

    const refund = { payment_id: payment.id, currency: "INR", status: "processed" };
    const partial = { ...refund, id: "rfnd_fixture1", amount: 20_000 };
    await sendWebhook("partial", "refund.processed", { ...payment, amount_refunded: 20_000 }, { refund: { entity: partial } }).expect(204);
    await sendWebhook("same-partial", "refund.processed", payment, { refund: { entity: partial } }).expect(204);
    expect((await student.send("get", path, 200)).body.data).toMatchObject({ status: "partially_refunded", refundedPaise: 20_000 });
    expect((await student.send("get", "/me/memberships", 200)).body.data[0].status).toBe("active");

    const remaining = { ...refund, id: "rfnd_fixture2", amount: 130_000 };
    await sendWebhook("full", "refund.processed", { ...payment, status: "refunded", amount_refunded: 150_000 }, { refund: { entity: remaining } }).expect(204);
    await sendWebhook("late-capture", "payment.captured", payment).expect(204);
    expect((await student.send("get", path, 200)).body.data).toMatchObject({ status: "refunded", refundedPaise: 150_000 });
    expect((await student.send("get", "/me/memberships", 200)).body.data[0].status).toBe("cancelled");
    expect((await db()`SELECT count(*) FROM refunds WHERE order_id = ${id}`)[0].count).toBe(2);
  });

  it("retries a failed payment and keeps an earlier full refund from activating a late captured order", async () => {
    const student = await register("checkout-late-capture@example.test");
    const attemptId = await gradedAttempt(student, published[0]);
    const quote = (await student.send("post", "/quotes", 200, { attemptId })).body.data;
    const { id } = (await student.send("post", "/orders", 200, { quoteId: quote.id })).body.data;
    const path = `/orders/${id}`;
    const { orderId } = (await student.send("post", `${path}/payment`, 200)).body.data;
    const gatewayOrder = await gateway.getOrder(orderId);
    gatewayOrder.status = "attempted";
    const failed: GatewayPayment = {
      id: "pay_retryfailed", order_id: orderId, amount: gatewayOrder.amount, currency: "INR",
      status: "failed", captured: false, amount_refunded: 0,
    };
    gateway.payments.set(failed.id, failed);
    await sendWebhook("failed-attempt", "payment.failed", failed).expect(204);
    expect((await student.send("get", path, 200)).body.data.paymentStatus).toBe("failed");
    expect((await student.send("post", `${path}/payment`, 200)).body.data.orderId).toBe(orderId);

    const payment = gateway.capture(orderId);
    const refund = { id: "rfnd_early", payment_id: payment.id, currency: "INR", status: "processed", amount: payment.amount };
    await sendWebhook("refund-before-paid", "refund.processed", {
      ...payment, status: "refunded", amount_refunded: payment.amount,
    }, { refund: { entity: refund } }).expect(204);
    await sendWebhook("paid-after-refund", "order.paid", payment, { order: { entity: gatewayOrder } }).expect(204);
    expect((await student.send("get", path, 200)).body.data).toMatchObject({ status: "refunded", refundedPaise: payment.amount });
    expect((await db()`SELECT count(*) FROM memberships WHERE order_id = ${id}`)[0].count).toBe(0);
  });

  it("keeps resumes and PDF exports private, validates edits, and detects concurrent changes", async () => {
    const owner = await register("resume-owner@example.test");
    const other = await register("resume-other@example.test");
    await owner.send("post", "/resumes", 403, { title: "Too early" });
    await payMembership(owner, "resume-owner-paid");
    await payMembership(other, "resume-other-paid");
    const created = await owner.send("post", "/resumes", 201, { title: "Software resume" });
    const resume = created.body.data;
    const path = `/resumes/${resume.id}`;

    expect(resume).toMatchObject({
      title: "Software resume", template: "classic", revision: 0,
      sections: { personal: { email: "resume-owner@example.test" } },
    });
    await request(app).get(`/api/v1${path}/pdf`).expect(401);
    await request(app).patch(`/api/v1${path}`).set("Cookie", [...owner.state.values()].join("; ")).expect(403);
    expect((await other.send("get", "/resumes", 200)).body.data).toEqual([]);
    await other.send("get", path, 404);
    await other.send("get", `${path}/pdf`, 404);
    await other.send("post", `${path}/duplicate`, 404, { title: "Stolen copy" });
    await other.send("delete", path, 404);

    const update = {
      title: resume.title, template: "modern", revision: 0,
      sections: {
        personal: {
          ...resume.sections.personal, fullName: "Anika Rao", headline: "Software developer",
          website: "https://example.test/portfolio", summary: "I build tools for learners.",
        },
        education: [{ qualification: "BSc", institution: "Institute", dates: "2022 - 2025", description: "" }],
        skills: ["TypeScript", "PostgreSQL"],
        experience: [{ title: "Intern", organization: "Studio", dates: "2025", location: "", description: "Built an editor." }],
        projects: [{ name: "Portal", role: "Developer", url: "https://example.test/portal", description: "" }],
        achievements: [{ title: "Award", issuer: "Institute", date: "2025", description: "" }],
      },
    };
    await other.send("patch", path, 404, update);
    await owner.send("patch", path, 400, { ...update, userId: resume.id });
    await owner.send("patch", path, 400, {
      ...update, sections: { ...update.sections, projects: [{ ...update.sections.projects[0], url: "javascript:alert(1)" }] },
    });
    const saved = await owner.send("patch", path, 200, update);
    expect(saved.body.data).toMatchObject({ template: "modern", revision: 1, sections: update.sections });
    await owner.send("patch", path, 200, update);
    await owner.send("patch", path, 409, { ...update, title: "Stale changes" });
    expect((await owner.send("get", path, 200)).body.data.title).toBe(update.title);
    await owner.send("get", `${path}/pdf?revision=0`, 409);
    const pdf = await owner.send("get", `${path}/pdf?revision=1`, 200);
    expect(pdf.headers["content-type"]).toMatch(/^application\/pdf/);
    expect(pdf.headers["cache-control"]).toBe("private, no-store");
    expect(pdf.headers["content-disposition"]).toMatch(/^attachment; filename="?resume\.pdf"?$/);
    expect(pdf.body.subarray(0, 5).toString()).toBe("%PDF-");

    const duplicate = (await owner.send("post", `${path}/duplicate`, 201, { title: "Software resume copy" })).body.data;
    expect(duplicate).toMatchObject({ title: "Software resume copy", template: "modern", revision: 0, sections: update.sections });
    expect(duplicate.id).not.toBe(resume.id);
    const copyPath = `/resumes/${duplicate.id}`;
    await owner.send("patch", copyPath, 200, { ...update, title: "Edited copy" });
    expect((await owner.send("get", path, 200)).body.data.title).toBe("Software resume");
    await owner.send("delete", path, 204);
    await owner.send("get", path, 404);
    await owner.send("get", `${path}/pdf`, 404);
    expect((await owner.send("get", copyPath, 200)).body.data.title).toBe("Edited copy");
  });

  it("requires a published exam, confirmed membership payment and saved resume before opening the dashboard", async () => {
    await request(app).get("/api/v1/me/dashboard").expect(401);
    await request(app).get("/api/v1/me/onboarding").expect(401);
    const email = "dashboard-student@example.test";
    const student = await register(email);
    const other = await register("dashboard-other@example.test");
    const progress = async (client = student) => (await client.send("get", "/me/onboarding", 200)).body.data;
    expect(await progress()).toEqual({ step: "exam" });
    await student.send("get", "/me/dashboard", 403);
    await student.send("get", "/resumes", 403);
    await gradedAttempt(student, exams[0]);
    expect(await progress()).toEqual({ step: "exam" });
    const attemptId = await gradedAttempt(student, published[0]);
    expect(await progress()).toEqual({ step: "payment", attemptId });
    const quote = (await student.send("post", "/quotes", 200, { attemptId })).body.data;
    const order = (await student.send("post", "/orders", 200, { quoteId: quote.id })).body.data;
    expect(await progress()).toEqual({ step: "payment", orderId: order.id });
    await student.send("get", "/me/dashboard", 403);
    await student.send("post", "/resumes", 403, { title: "Awaiting payment" });
    expect(await progress(other)).toEqual({ step: "exam" });
    await other.send("get", "/me/dashboard", 403);
    await student.send("get", "/admin/reports", 403);
    await student.send("get", "/admin/users", 403);

    const payment = (await student.send("post", `/orders/${order.id}/payment`, 200)).body.data;
    await sendWebhook("dashboard-capture", "payment.captured", gateway.capture(payment.orderId)).expect(204);
    expect(await progress()).toEqual({ step: "resume" });
    const draft = (await student.send("post", "/resumes", 201, { title: "Private dashboard draft" })).body.data;
    expect(await progress()).toEqual({ step: "resume", resumeId: draft.id });
    await student.send("get", "/me/dashboard", 403);
    await student.send("patch", `/resumes/${draft.id}`, 200, {
      title: draft.title, template: draft.template, sections: draft.sections, revision: draft.revision,
    });
    expect(await progress()).toEqual({ step: "dashboard" });
    const userId = (await student.send("get", "/me", 200)).body.data.id;
    const otherId = (await other.send("get", "/me", 200)).body.data.id;
    const [courseId, lessonId, lectureEnrollment, otherEnrollment, assessmentId, classId, classAssessmentId] =
      Array.from({ length: 7 }, () => newId());
    const sql = db();
    await sql`INSERT INTO learning_courses (_id, module, title, description, price_paise, status)
      VALUES (${courseId}, 'schooling', 'Dashboard course', 'Dashboard course', 0, 'published')`;
    await sql`INSERT INTO learning_lessons (_id, course_id, sequence, title, content)
      VALUES (${lessonId}, ${courseId}, 1, 'Lesson one', 'Private lesson content')`;
    await sql`INSERT INTO learning_enrollments (_id, user_id, course_id, price_paise, status)
      VALUES (${lectureEnrollment}, ${userId}, ${courseId}, 0, 'active'),
        (${otherEnrollment}, ${otherId}, ${courseId}, 0, 'active')`;
    await sql`INSERT INTO learning_progress (enrollment_id, lesson_id, course_id)
      VALUES (${lectureEnrollment}, ${lessonId}, ${courseId})`;
    await sql`INSERT INTO learning_assessments (_id, course_id) VALUES (${assessmentId}, ${courseId})`;
    await sql`INSERT INTO learning_assessment_versions (assessment_id, version, status, definition)
      VALUES (${assessmentId}, 1, 'published', '{"title":"Dashboard assessment","required":true,"correctOptionId":"secret"}')`;
    await sql`INSERT INTO learning_academic_programs
      (course_id, starts_on, ends_on, exam_opens_at, exam_closes_at, results_at, internship_starts_on, internship_ends_on, assessment_id, version)
      VALUES (${courseId}, '2025-01-01', '2025-11-01', now() - interval '1 hour', now(), now() + interval '1 day',
        '2099-01-01', '2099-03-01', ${assessmentId}, 1)`;
    await sql`INSERT INTO learning_assessment_attempts (_id, assessment_id, version, course_id, enrollment_id, number, status, result)
      VALUES (${newId()}, ${assessmentId}, 1, ${courseId}, ${lectureEnrollment}, 1, 'graded', '{"passed":true,"scorePercent":78}'),
        (${newId()}, ${assessmentId}, 1, ${courseId}, ${otherEnrollment}, 1, 'graded', '{"passed":true,"scorePercent":99}')`;
    await sql`INSERT INTO teaching_classes (_id, title, teacher_id) VALUES (${classId}, 'Dashboard class', ${otherId})`;
    await sql`INSERT INTO teaching_roster (class_id, student_id) VALUES (${classId}, ${userId}), (${classId}, ${otherId})`;
    await sql`INSERT INTO teaching_assessments (_id, class_id, title, instructions, max_points)
      VALUES (${classAssessmentId}, ${classId}, 'Class exercise', 'Private exercise directions', 10)`;
    await sql`INSERT INTO teaching_marks (assessment_id, class_id, student_id, points)
      VALUES (${classAssessmentId}, ${classId}, ${userId}, 7), (${classAssessmentId}, ${classId}, ${otherId}, 9)`;
    const card = await student.send("get", "/me/dashboard", 200);
    expect(card.headers["cache-control"]).toBe("private, no-store");
    expect(card.body.data).toMatchObject({
      account: { email }, checkoutMode: "test",
      memberships: [{ orderId: order.id, status: "active", mode: "test" }],
      orders: [{ id: order.id, status: "fulfilled" }], resumes: [{ id: draft.id, title: draft.title }],
    });
    expect(card.body.data.examResults).toContainEqual({ attemptId, scorePercent: 96, discountPercent: 50 });
    expect(card.text).not.toMatch(/correctOptionId|passwordHash|"sections":/);
    expect(card.body.data.learning).toMatchObject({
      enrollments: [{ id: lectureEnrollment, completedLessons: 1, requiredAssessments: 1, passedRequiredAssessments: 0 }],
      classes: [{ id: classId, title: "Dashboard class" }],
      attempts: [{ enrollmentId: lectureEnrollment, attempt: { status: "graded", title: "Dashboard assessment" } }],
      classAssessments: [{ id: classAssessmentId, title: "Class exercise", points: 7 }],
    });
    expect(card.body.data.learning.attempts[0].attempt.result).toBeUndefined();
    expect(card.text).not.toContain(otherEnrollment);
    await sql`UPDATE learning_academic_programs SET results_at = exam_closes_at WHERE course_id = ${courseId}`;
    const released = await student.send("get", "/me/dashboard", 200);
    expect(released.body.data.learning.attempts[0].attempt.result.scorePercent).toBe(78);
    await sql`UPDATE teaching_roster SET active = false WHERE class_id = ${classId} AND student_id = ${userId}`;
    expect((await student.send("get", "/me/dashboard", 200)).body.data.learning).toMatchObject({ classes: [], classAssessments: [] });

    await db()`UPDATE memberships SET starts_at = now() - interval '1 year', ends_at = now() - interval '1 day' WHERE order_id = ${order.id}`;
    expect(await progress()).toEqual({ step: "dashboard" });
    await db()`UPDATE memberships SET mode = 'live' WHERE order_id = ${order.id}`;
    expect(await progress()).toEqual({ step: "exam" });
    await db()`UPDATE memberships SET mode = 'test', status = 'cancelled' WHERE order_id = ${order.id}`;
    await student.send("get", "/me/dashboard", 403);
    await db()`UPDATE users SET roles = ARRAY['teacher'] WHERE email = ${email}`;
    expect(await progress()).toEqual({ step: "dashboard", workspace: "teacher" });
    expect((await student.send("get", "/me/dashboard", 200)).body.data).toMatchObject({ exams: null, resumes: [] });
  });

  it("reports cohort conversion and ledger totals by payment mode and gives admins safe, paginated account records", async () => {
    await request(app).get("/api/v1/admin/reports").expect(401);
    const email = "dashboard-admin@example.test";
    const operator = await register(email);
    const totp = await enroll(operator);
    await bootstrapSuperAdmin(email);
    await operator.send("post", "/auth/login", 200, { ...identity, email, password });
    await operator.send("post", "/auth/mfa/verify", 200, { code: totp.generate() });
    const reportPath = "/admin/reports?mode=test&days=7";
    const before = (await operator.send("get", reportPath, 200)).body.data;
    await operator.send("get", "/admin/reports?mode=something&days=7", 400);
    await operator.send("get", "/admin/reports?days=1", 400);

    const studentEmail = "dashboard-report-student@example.test";
    const student = await register(studentEmail);
    await student.send("put", "/me/notifications/preferences", 200, { support: true, membership: false });
    const attemptId = await gradedAttempt(student, published[1]);
    await gradedAttempt(student, exams[0]);
    const quote = (await student.send("post", "/quotes", 200, { attemptId })).body.data;
    const order = (await student.send("post", "/orders", 200, { quoteId: quote.id })).body.data;
    const checkout = (await student.send("post", `/orders/${order.id}/payment`, 200)).body.data;
    const capture = gateway.capture(checkout.orderId);
    await sendWebhook("report-capture", "payment.captured", capture).expect(204);
    expect((await student.send("get", "/me/notifications", 200)).body.data.notifications).toEqual([]);
    const refund = { id: "rfnd_report", payment_id: capture.id, currency: "INR", status: "processed", amount: 10_000 };
    await sendWebhook("report-refund", "refund.processed", { ...capture, amount_refunded: 10_000 },
      { refund: { entity: refund } }).expect(204);

    const response = await operator.send("get", reportPath, 200);
    const report = response.body.data;
    expect(report).toMatchObject({
      mode: "test", days: 7, activeMemberships: before.activeMemberships + 1,
      funnel: {
        registered: before.funnel.registered + 1,
        startedExam: before.funnel.startedExam + 1, paid: before.funnel.paid + 1,
      },
      payments: {
        ordersPlaced: before.payments.ordersPlaced + 1, capturedOrders: before.payments.capturedOrders + 1,
        grossPaise: before.payments.grossPaise + 150_000, refundedPaise: before.payments.refundedPaise + 10_000,
        netCapturedPaise: before.payments.netCapturedPaise + 140_000,
      },
    });
    expect(report.orders).toEqual(expect.arrayContaining([expect.objectContaining({ id: order.id, status: "partially_refunded" })]));
    expect(response.text).not.toContain("correctOptionId");
    expect((await operator.send("get", "/admin/reports?mode=live&days=90", 200)).body.data).toMatchObject({
      activeMemberships: 0, funnel: { paid: 0 }, payments: { grossPaise: 0, refundedPaise: 0 }, orders: [],
    });

    const directory = await operator.send("get", `/admin/users?email=${encodeURIComponent(studentEmail.toUpperCase())}`, 200);
    expect(directory.body.data.accounts).toHaveLength(1);
    expect(Object.keys(directory.body.data.accounts[0]).sort()).toEqual(["email", "id", "name", "registeredAt", "roles", "status"]);
    expect(directory.body.data.accounts[0].email).toBe(studentEmail);
    await operator.send("get", "/admin/users?after=invalid", 400);

    const sql = db();
    const [{ _id: studentId }] = await sql`SELECT _id FROM users WHERE email = ${studentEmail}`;
    const courseId = newId();
    const enrollmentId = newId();
    await sql`INSERT INTO learning_courses (_id, title, module, description, price_paise)
      VALUES (${courseId}, '=PRIVATE TITLE', 'english-language', 'Historical test order', 5000)`;
    await sql`INSERT INTO learning_enrollments (_id, user_id, course_id, status, price_paise)
      VALUES (${enrollmentId}, ${studentId}, ${courseId}, 'active', 5000)`;
    await sql`INSERT INTO orders (_id, user_id, kind, enrollment_id, mode, pricing, status, payment_status, open,
      refunded_paise, created_at, paid_at)
      VALUES (${newId()}, ${studentId}, 'course', ${enrollmentId}, 'test', ${sql.json({ totalPaise: 5000 })},
      'partially_refunded', 'captured', FALSE, 500, '2024-02-29T23:59:59Z', '2024-03-01T00:00:00Z')`;
    const operationsPath = "/admin/super-admin/operations";
    const period = "from=2024-03-01&to=2024-03-02";
    await student.send("get", `${operationsPath}?${period}`, 403);
    await student.send("get", `${operationsPath}/export?${period}&view=services`, 403);
    await operator.send("get", `${operationsPath}?from=2024-01-01&to=2024-04-01`, 400);
    await operator.send("get", `${operationsPath}?from=2024-03-02&to=2024-03-01`, 400);
    await operator.send("get", `${operationsPath}?from=2024-02-30&to=2024-03-01`, 400);
    const operations = (await operator.send("get", `${operationsPath}?${period}&mode=test`, 200)).body.data;
    expect(operations.current.totals).toEqual({ placed: 0, captured: 1, grossPaise: 5000, refundedPaise: 500, netPaise: 4500 });
    expect(operations.current.daily.map(({ captured }: { captured: number }) => captured)).toEqual([1, 0]);
    expect(operations.current.services).toContainEqual({ service: "course", ...operations.current.totals });
    expect(operations.previous).toMatchObject({ from: "2024-02-28", to: "2024-02-29", totals: { placed: 1, captured: 0 } });
    const live = (await operator.send("get", `${operationsPath}?${period}&mode=live`, 200)).body.data;
    expect(live.current.totals.grossPaise).toBe(0);
    const csv = await operator.send("get", `${operationsPath}/export?${period}&mode=test&view=services`, 200);
    expect(csv.headers["cache-control"]).toBe("private, no-store");
    expect(csv.headers["content-type"]).toMatch(/^text\/csv/);
    expect(csv.headers["content-disposition"]).toContain("checkout-services-test-2024-03-01-2024-03-02.csv");
    expect(csv.text).toContain(",Learning courses,0,1,5000,500,4500\r\n");
    expect(csv.text).toContain(",Learning courses,1,0,0,0,0\r\n");
    expect(csv.text).not.toContain("PRIVATE TITLE");
    expect(csv.text).not.toContain(studentEmail);

    const pending = Array.from({ length: 26 }, (_, index) => ({ _id: newId(), email: `dashboard-pending-${index}@example.test` }));
    await sql`INSERT INTO users ${sql(pending, "_id", "email")}`;
    const first = (await operator.send("get", "/admin/users?status=pending", 200)).body.data;
    const second = (await operator.send("get", `/admin/users?status=pending&after=${first.nextCursor}`, 200)).body.data;
    expect(first.accounts).toHaveLength(25);
    expect(second.accounts.length).toBeGreaterThan(0);
    expect(new Set([...first.accounts, ...second.accounts].map(({ id }) => id)).size).toBe(25 + second.accounts.length);
  });

  it("publishes the new service catalogs and settles quotes, tickets, benefits, attendance, and product returns", async () => {
    const adminEmail = "services-admin@example.test";
    const admin = await register(adminEmail);
    const totp = await enroll(admin);
    await bootstrapSuperAdmin(adminEmail);
    await admin.send("post", "/auth/login", 200, { ...identity, email: adminEmail, password });
    await admin.send("post", "/auth/mfa/verify", 200, { code: totp.generate() });
    const member = await register("services-member@example.test");
    const other = await register("services-other@example.test");
    const adminPath = "/admin/services";
    const mine = "/me/services";
    const partner = { partner: "Fixture partner", partnerVerified: true };
    const startsAt = "2099-03-10T10:00:00+05:30";
    const draft = { title: "Fixture listing", description: "Fixture scheduling and checkout." };
    const examples = [
      { kind: "events", option: "ticket", basePaise: 50_000, startsAt, capacity: 2, location: "Test hall" },
      { ...partner, kind: "medical-counselling", option: "personal", startsAt, capacity: 1, location: "Fixture clinic" },
      { kind: "yoga-and-meditation", option: "short" },
      { ...partner, kind: "healing-and-mental-health", option: "custom", durationDays: 60 },
      { ...partner, kind: "travel", option: "car" },
      { ...partner, kind: "hotels", option: "stay", location: "Delhi" },
      { ...partner, kind: "bank-loans", option: "referral", partnerUrl: "https://lender.example.test/portal" },
      { ...partner, kind: "hospitals", option: "annual" },
      { kind: "product-selling", option: "iphone", basePaise: 8_000_000, capacity: 1, sku: "IPHONE-FIXTURE" },
    ] satisfies Omit<ServiceOfferingDraft, "title" | "description">[];
    await member.send("post", `${adminPath}/catalog`, 403, { ...draft, ...examples[0] });
    await admin.send("post", `${adminPath}/catalog`, 400, { ...draft, ...examples[1], partnerVerified: false });
    const listings = new Map<string, ServiceOffering>();
    for (const example of examples) {
      const created = (await admin.send("post", `${adminPath}/catalog`, 201, { ...draft, ...example, title: example.kind })).body.data as ServiceOffering;
      expect((await member.send("get", `/services/catalog/${example.kind}`, 200)).body.data).toEqual([]);
      await admin.send("patch", `${adminPath}/catalog/${created.id}`, 200, { status: "published" });
      const publicListing = (await member.send("get", `/services/catalog/${example.kind}/${created.id}`, 200)).body.data;
      expect(publicListing).toMatchObject({ id: created.id, title: example.kind });
      expect(publicListing).not.toHaveProperty("partnerUrl");
      listings.set(example.kind, created);
    }
    const promo = (await admin.send("post", `${adminPath}/promotions`, 201, {
      kind: "events", code: "EVENT10", title: "Event saving", description: "Save on admission", percent: 10, maxUses: 1, expiresAt: startsAt,
    })).body.data;
    await admin.send("patch", `${adminPath}/promotions/${promo.id}`, 200, { status: "published" });
    expect((await member.send("get", "/services/promotions", 200)).body.data).toMatchObject([{ code: "EVENT10" }]);

    async function requestFor(kind: string, extra: object = {}, client = member) {
      return (await client.send("post", mine, 201, {
        offeringId: listings.get(kind)!.id, quantity: 1, consent: true, ...extra,
      })).body.data as ServiceRequest;
    }

    async function startOrder(item: ServiceRequest, code?: string) {
      return (await member.send("post", `${mine}/${item.id}/accept`, 200, { revision: item.quote!.revision, code })).body.data.orderId as string;
    }

    async function capture(orderId: string, event: string) {
      const payment = (await member.send("post", `/service-orders/${orderId}/payment`, 200)).body.data;
      await sendWebhook(event, "payment.captured", gateway.capture(payment.orderId)).expect(204);
      return (await member.send("get", `/service-orders/${orderId}`, 200)).body.data as ServiceOrder;
    }

    const tickets = await requestFor("events", { quantity: 2 });
    const otherTicket = await requestFor("events", {}, other);
    const ticketOrder = await startOrder(tickets, "EVENT10");
    await other.send("get", `/service-orders/${ticketOrder}`, 404);
    await other.send("post", `${mine}/${otherTicket.id}/accept`, 409, { revision: 1 });
    const paidTickets = await capture(ticketOrder, "paid-service-event");
    expect(paidTickets.pricing).toMatchObject({ basePaise: 100_000, feePaise: 40_000, discountPaise: 10_000, totalPaise: 130_000 });
    expect(paidTickets.serviceRequest.status).toBe("active");
    await member.send("get", `${mine}/${tickets.id}/ticket`, 200);
    await other.send("get", `${mine}/${tickets.id}/ticket`, 404);
    await admin.send("post", `${adminPath}/check-in`, 200, { code: paidTickets.serviceRequest.code });
    await admin.send("post", `${adminPath}/check-in`, 409, { code: paidTickets.serviceRequest.code });

    const medical = listings.get("medical-counselling")!;
    await member.send("post", mine, 400, { offeringId: medical.id, quantity: 1, consent: false });
    const medicalRequest = await requestFor("medical-counselling");
    const paidMedical = await capture(await startOrder(medicalRequest), "paid-service-medical");
    expect(paidMedical.pricing.totalPaise).toBe(100_000);
    await member.send("post", `${mine}/${medicalRequest.id}/cancel`, 200, {});
    expect((await member.send("get", `/service-orders/${paidMedical.id}`, 200)).body.data.status).toBe("refund_pending");

    const yoga = await requestFor("yoga-and-meditation");
    const paidYoga = await capture(await startOrder(yoga), "paid-service-yoga");
    expect(paidYoga.pricing.totalPaise).toBe(1_000_000);
    expect(paidYoga.serviceRequest.validUntil).toBeDefined();
    const sessionId = newId();
    await db()`INSERT INTO service_sessions (_id, offering_id, starts_at, location) VALUES (${sessionId}, ${yoga.offeringId}, now(), 'Fixture studio')`;
    await admin.send("patch", `${adminPath}/requests/${yoga.id}`, 204, { action: "attendance", sessionId });
    const healing = await requestFor("healing-and-mental-health");
    expect((await capture(await startOrder(healing), "paid-service-healing")).pricing.totalPaise).toBe(650_000);

    for (const [kind, extra, total] of [
      ["travel", { from: "Delhi", destination: "Jaipur", startsOn: "2099-04-01", guests: 2 }, 130_000],
      ["hotels", { startsOn: "2099-04-01", endsOn: "2099-04-03", guests: 2 }, 130_000],
      ["bank-loans", {}, 530_000],
    ] as const) {
      const enquiry = await requestFor(kind, extra);
      expect(enquiry.status).toBe("requested");
      await member.send("post", `${mine}/${enquiry.id}/accept`, 409, { revision: 1 });
      const quote = { partnerPaise: 25_000, feePaise: 5_000, note: "Fixture partner confirmed availability." };
      await admin.send("put", `${adminPath}/requests/${enquiry.id}/quote`, 200, quote);
      const latest = (await admin.send("put", `${adminPath}/requests/${enquiry.id}/quote`, 200, quote)).body.data as ServiceRequest;
      await member.send("post", `${mine}/${enquiry.id}/accept`, 409, { revision: 1 });
      const paid = await capture(await startOrder(latest), `paid-service-${kind}`);
      expect(paid.pricing.totalPaise).toBe(total);
      if (kind === "bank-loans") expect(paid.serviceRequest.partnerUrl).toBe("https://lender.example.test/portal");
    }
    const hospital = await requestFor("hospitals");
    const paidHospital = await capture(await startOrder(hospital), "paid-service-hospital");
    const claim = { action: "hospital-benefit", code: paidHospital.serviceRequest.code, reference: "test-invoice", eligiblePaise: 200_000 };
    expect((await admin.send("patch", `${adminPath}/requests/${hospital.id}`, 200, claim)).body.data.discountPaise).toBe(20_000);
    await admin.send("patch", `${adminPath}/requests/${hospital.id}`, 409, claim);

    const product = await requestFor("product-selling", { shippingAddress: "10 Example Street" });
    const productOrder = await capture(await startOrder(product), "paid-service-iphone");
    expect(productOrder.pricing.totalPaise).toBe(8_000_000);
    await admin.send("patch", `${adminPath}/requests/${product.id}`, 200, { action: "ship", tracking: "test-tracking" });
    expect((await member.send("post", `${mine}/${product.id}/cancel`, 200, {})).body.data.status).toBe("return_requested");
    await admin.send("patch", `${adminPath}/requests/${product.id}`, 200, { action: "cancel" });
    expect((await member.send("get", `/service-orders/${productOrder.id}`, 200)).body.data.status).toBe("refund_pending");
  }, 20_000);
});
