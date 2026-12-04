import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer } from "node:net";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { Secret, TOTP } from "otpauth";
import postgres from "postgres";
import { createApp } from "../../apps/api/dist/app.js";
import { parseEnv } from "../../apps/api/dist/config/env.js";
import { closeDatabase, migrateDatabase, newId, openDatabase } from "../../apps/api/dist/db/database.js";
import { encryptSecret, hashPassword } from "../../apps/api/dist/modules/auth/credentials.js";
import { createAuthEmail } from "../../apps/api/dist/modules/auth/email.js";
import { bootstrapSuperAdmin } from "../../apps/api/dist/modules/auth/roles.js";
import { createRazorpayGateway } from "../../apps/api/dist/modules/checkout/razorpay.js";
import { loadExamBank, parseExamBank } from "../../apps/api/dist/modules/membership-exams/bank.js";
import { publishExamVersions } from "../../apps/api/dist/modules/membership-exams/models.js";
import { razorpaySimulator } from "./razorpay-simulator.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const webDirectory = resolve(root, "apps/web");
const registeredNames = new Map();
const mobile = "9876543210";
const dateOfBirth = "2005-08-15";

export async function fillRegistrationDetails(page, email, name, password) {
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByLabel("Father’s name", { exact: true }).fill("Test Parent One");
  await page.getByLabel("Mother’s name", { exact: true }).fill("Test Parent Two");
  await page.getByLabel("Mobile number", { exact: true }).fill(mobile);
  await page.getByLabel("Email address", { exact: true }).fill(email);
  await page.getByLabel("Date of birth", { exact: true }).fill(dateOfBirth);
  await page.getByLabel("Address", { exact: true }).fill("10 Example Street");
  await page.getByLabel("School name", { exact: true }).fill("Example School");
  await page.getByLabel("Password", { exact: true }).fill(password);
  registeredNames.set(email, name);
}

export async function fillLoginDetails(page, email, password) {
  const registeredName = registeredNames.get(email);
  if (registeredName) {
    await page.getByLabel("Name", { exact: true }).fill(registeredName);
    await page.getByLabel("Mobile number", { exact: true }).fill(mobile);
    await page.getByLabel("Date of birth", { exact: true }).fill(dateOfBirth);
  } else {
    await page.getByRole("link", { name: "Sign in to an older account", exact: true }).click();
    await page.getByText("Use the email address and password linked to your existing account.", { exact: true }).waitFor();
  }
  await page.getByLabel("Email address", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
}

export async function until(read, description, timeout = 12_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const value = await read();
    if (value) return value;
    await delay(150);
  }
  throw new Error(`Timed out waiting for ${description}.`);
}

function mockInbox(messages) {
  return createServer((socket) => {
    let buffer = "";
    let data;
    socket.setEncoding("utf8");
    socket.write("220 localhost QA SMTP\r\n");
    socket.on("data", (chunk) => {
      buffer += chunk;
      let end;
      while ((end = buffer.indexOf("\r\n")) !== -1) {
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        if (data && line === ".") {
          messages.push(data.join("\r\n"));
          data = undefined;
          socket.write("250 message accepted\r\n");
        } else if (data) data.push(line);
        else if (/^(EHLO|HELO) /i.test(line)) socket.write("250 localhost\r\n");
        else if (line === "DATA") {
          data = [];
          socket.write("354 end with a dot\r\n");
        } else if (line === "QUIT") socket.end("221 goodbye\r\n");
        else socket.write("250 OK\r\n");
      }
    });
  });
}

function listen(server, port, host) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      server.removeListener("error", reject);
      resolve(server.address().port);
    });
  });
}

function close(server) {
  return server?.listening ? new Promise((done) => server.close(done)) : undefined;
}

export async function setup(t, visaDocuments) {
  const uri = process.env.TEST_DATABASE_URL;
  assert.ok(uri, "Set TEST_DATABASE_URL to an isolated PostgreSQL instance.");
  const manifest = JSON.parse(await readFile(resolve(webDirectory, ".next/routes-manifest.json"), "utf8"));
  const rewrites = Array.isArray(manifest.rewrites) ? manifest.rewrites : Object.values(manifest.rewrites).flat();
  const target = new URL(rewrites.find(({ source }) => source === "/api/v1/:path*").destination);
  assert.ok(["localhost", "127.0.0.1"].includes(target.hostname), "Build Next.js with a loopback API_INTERNAL_URL for QA.");

  const webPort = Number(process.env.TIG_E2E_WEB_PORT ?? 3074);
  const origin = `http://localhost:${webPort}`;
  const schema = `tig_e2e_${randomBytes(8).toString("hex")}`;
  const admin = postgres(uri, { max: 1, connect_timeout: 5, onnotice: () => {} });
  const messages = [];
  const smtp = mockInbox(messages);
  let api, web, schemaCreated;
  t.after(async () => {
    if (web && web.exitCode === null && web.signalCode === null) {
      const exited = new Promise((done) => web.once("exit", done));
      web.kill();
      await exited;
    }
    await close(api);
    await close(smtp);
    await closeDatabase();
    try {
      if (schemaCreated) await admin`DROP SCHEMA ${admin(schema)} CASCADE`;
    } finally {
      await admin.end({ timeout: 5 });
    }
  });

  await admin`CREATE SCHEMA ${admin(schema)}`;
  schemaCreated = true;
  const sql = openDatabase(uri, schema);
  await migrateDatabase();
  const exams = parseExamBank(loadExamBank(undefined, false).map(({ category, questions, version, durationMinutes }) =>
    ({ category, questions, version, durationMinutes })), false);
  await publishExamVersions(exams);
  const smtpPort = await listen(smtp, 0, "127.0.0.1");
  const accessKey = randomBytes(32);
  const mfaKey = randomBytes(32);
  const sendEmail = createAuthEmail(parseEnv({
    NODE_ENV: "test", AUTH_ENABLED: "true", DATABASE_URL: uri, WEB_ORIGIN: origin,
    JWT_ACCESS_SECRET: accessKey.toString("hex"), MFA_ENCRYPTION_KEY: mfaKey.toString("hex"),
    SMTP_HOST: "127.0.0.1", SMTP_PORT: String(smtpPort), EMAIL_FROM: "qa@example.test",
  }));
  const gateway = razorpaySimulator();
  const { keyId, keySecret, webhookSecret } = gateway;
  const application = createApp(() => "connected", { origin, accessKey, mfaKey, sendEmail }, exams, {
    keyId, keySecret, webhookSecret, mode: "test", gateway: createRazorpayGateway(keyId, keySecret, gateway.send),
  }, visaDocuments);
  api = application.listen(Number(target.port || 80), target.hostname);
  await new Promise((done, reject) => { api.once("error", reject); api.once("listening", done); });
  web = spawn(process.execPath, [resolve(root, "node_modules/next/dist/bin/next"), "start", "-p", String(webPort), "-H", "localhost"], {
    cwd: webDirectory, stdio: "inherit", windowsHide: true, env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
  });
  await until(async () => {
    if (web.exitCode !== null) throw new Error("Next.js exited during startup.");
    return fetch(`${origin}/api/v1/health/ready`, { signal: AbortSignal.timeout(1000) })
      .then((response) => response.ok).catch(() => false);
  }, "Next.js and the API proxy");

  async function accountEmailLink(email, route, mode = "") {
    const query = mode ? `\\?${mode}=1` : "";
    const linkPattern = new RegExp(`http://localhost:\\d+/${route}${query}#token=[\\w-]+`);
    return until(() => messages.filter((message) => message.includes(`To: ${email}`))
      .map((message) => message.replace(/=\r\n/g, "").replace(/=3D/g, "=").match(linkPattern)?.[0])
      .find(Boolean), `${route} email`);
  }

  async function staffAccount(email, password) {
    const id = newId();
    const secret = new Secret({ size: 20 });
    await sql`INSERT INTO users (_id, email, name, status, password_hash, mfa_secret)
      VALUES (${id}, ${email}, 'QA Operator', 'active', ${await hashPassword(password)}, ${encryptSecret(secret.base32, mfaKey, id)})`;
    await bootstrapSuperAdmin(email);
    return new TOTP({ secret });
  }

  async function legacyCourseDraft(title, pricePaise, lessonContents) {
    const id = newId();
    // These fixtures exercise courses created before module-specific drafting rules.
    await sql.begin(async (transaction) => {
      await transaction`INSERT INTO learning_courses (_id, module, title, description, price_paise)
        VALUES (${id}, 'english-language', ${title}, 'Grammar and spoken practice.', ${pricePaise})`;
      const lessons = lessonContents.map((content, index) => ({
        _id: newId(), course_id: id, sequence: index + 1, title: `Practice ${index + 1}`, content,
      }));
      await transaction`INSERT INTO learning_lessons ${transaction(lessons)}`;
    });
    return id;
  }

  return {
    origin, sql, gateway, exams, staffAccount, legacyCourseDraft,
    verificationLink: (email) => accountEmailLink(email, "verify-email", "signup"),
    teacherInvitationLink: (email) => accountEmailLink(email, "verify-email", "teacher"),
    passwordResetLink: (email) => accountEmailLink(email, "reset-password"),
  };
}
