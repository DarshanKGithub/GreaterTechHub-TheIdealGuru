import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, readdir, readFile, rmdir, unlink } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { chromium } from "playwright";
import { createVisaDocumentStore, scanVisaDocument } from "../../apps/api/dist/modules/education-visa/storage.js";
import { setup } from "./phase-one-fixture.mjs";
import { interceptCheckout } from "./razorpay-simulator.mjs";
import { checkAccessibility } from "./accessibility.mjs";
import { rehearseVisaRestore } from "./visa-restore-rehearsal.mjs";

const password = "Synthetic education visa QA password";
const root = "/education-visa";
const adminPath = "/admin/education-visa";
const mine = "/me/education-visa";
const button = (page, name) => page.getByRole("button", { name, exact: true });
const link = (page, name) => page.getByRole("link", { name, exact: true });

test("Education Visa quotes country services, protects scanned documents and tracks applications", { timeout: 120_000 }, async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "tig-visa-"));
  const received = [];
  const scanner = createServer((socket) => {
    let frame = Buffer.alloc(0);
    socket.on("data", (chunk) => {
      frame = Buffer.concat([frame, chunk]);
      if (frame.length < 14) return;
      const size = frame.readUInt32BE(10);
      if (frame.length < 18 + size) return;
      assert.equal(frame.subarray(0, 10).toString(), "zINSTREAM\0");
      assert.equal(frame.readUInt32BE(14 + size), 0);
      const file = frame.subarray(14, 14 + size);
      received.push(file);
      const value = file.toString();
      socket.end(value.includes("scanner-refused") ? "stream: error ERROR\0"
        : value.includes("scanner-flag") ? "stream: Synthetic-Flag FOUND\0" : "stream: OK\0");
    });
  });
  await new Promise((done) => scanner.listen(0, "127.0.0.1", done));
  t.after(async () => {
    await new Promise((done) => scanner.close(done));
    for (const file of await readdir(directory)) await unlink(join(directory, file));
    await rmdir(directory);
  });
  const storageOptions = {
    directory, key: randomBytes(32), scan: (bytes) => scanVisaDocument(bytes, "127.0.0.1", scanner.address().port),
  };
  const store = createVisaDocumentStore(storageOptions);
  const { origin, sql, gateway, staffAccount, verificationLink } = await setup(t, store);
  const api = `${origin}/api/v1`;
  const browser = await chromium.launch({ executablePath: process.env.TIG_E2E_BROWSER_EXECUTABLE });
  try {
    const adminContext = await browser.newContext();
    const admin = await adminContext.newPage();
    const student = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const outsider = await browser.newPage();
    for (const page of [admin, student, outsider]) page.setDefaultTimeout(10_000);
    await interceptCheckout(student);
    async function login(page, email) {
      await page.goto(`${origin}/login`);
      await page.getByLabel("Email address").fill(email);
      await page.getByLabel("Password", { exact: true }).fill(password);
      await button(page, "Sign in").click();
    }
    async function register(page, email, name) {
      await page.goto(`${origin}/register`);
      await page.getByLabel("Email address").fill(email);
      await button(page, "Send verification link").click();
      await page.goto(await verificationLink(email));
      await page.getByLabel("Name", { exact: true }).fill(name);
      await page.getByLabel("Password", { exact: true }).fill(password);
      await button(page, "Verify and create account").click();
      await page.getByText("Your account is ready. You can sign in now.", { exact: true }).waitFor();
      await login(page, email);
      await page.getByRole("heading", { name: "Membership exam", exact: true }).waitFor();
    }
    async function session(page) {
      const csrf = await page.request.get(`${api}/auth/csrf`);
      const headers = { Origin: origin, "X-CSRF-Token": (await csrf.json()).data.token };
      async function call(method, path, data, expected, type) {
        const response = await page.request[method](`${api}${path}`, { data, headers: type ? { ...headers, "Content-Type": type } : headers });
        const payload = response.headers()["content-type"]?.includes("json") ? await response.json() : await response.body();
        assert.equal(response.status(), expected, Buffer.isBuffer(payload) ? "Unexpected binary response" : JSON.stringify(payload));
        return payload.data ?? payload.error ?? payload;
      }
      return call;
    }
    const adminEmail = "visa-admin@example.test";
    const authenticator = await staffAccount(adminEmail, password);
    await login(admin, adminEmail);
    await admin.getByLabel("Authenticator code").fill(authenticator.generate());
    await button(admin, "Verify and sign in").click();
    await link(admin, "Administration").click();
    await link(admin, "Manage Education Visa").click();
    await register(student, "visa-student@example.test", "Visa Applicant");
    await register(outsider, "visa-outsider@example.test", "Another Applicant");
    const staff = await session(admin);
    const own = await session(student);
    const other = await session(outsider);
    await own("get", `${adminPath}/offerings`, undefined, 403);

    const draft = { country: "Canada", title: "Study permit", description: "Education visa application support.",
      checklist: [{ label: "Admission letter", required: true }] };
    await link(admin, "Create visa offering").click();
    await admin.getByLabel("Country").fill(draft.country);
    await admin.getByLabel("Offering title").fill(draft.title);
    await admin.getByLabel("Description").fill(draft.description);
    await admin.getByLabel("Document 1").fill("Admission letter");
    await button(admin, "Create draft offering").click();
    await button(admin, "Publish offering").waitFor();
    const [listing] = await staff("get", `${adminPath}/offerings`, undefined, 200);
    await own("get", `${root}/${listing.id}`, undefined, 404);
    await button(admin, "Publish offering").click();
    await admin.getByText("Offering published.", { exact: true }).waitFor();
    const second = await staff("post", `${adminPath}/offerings`, {
      ...draft, country: "Germany", title: "Student visa", checklist: [{ label: "Proof of enrollment", required: true }],
    }, 201);
    await staff("patch", `${adminPath}/offerings/${second.id}`, { status: "published" }, 200);
    assert.equal((await own("get", `${root}/${second.id}`, undefined, 200)).checklist[0].label, "Proof of enrollment");
    await student.goto(`${origin}${root}`);
    await link(student, "Canada · Study permit").click();
    await button(student, "Request a visa quote").click();
    await student.getByText("Staff will prepare a quote for this destination.", { exact: true }).waitFor();
    const [record] = await own("get", mine, undefined, 200);
    assert.equal((await own("post", `${root}/requests`, { offeringId: listing.id }, 201)).id, record.id);
    const personal = `${mine}/${record.id}`;
    const adminCase = `${adminPath}/cases/${record.id}`;
    const [item] = record.checklist;
    await other("get", personal, undefined, 404);
    await own("post", "/documents/upload-intents", { itemId: item.id }, 409);

    const deadline = new Date(Date.now() + 2 * 86_400_000);
    const quoteInput = { amountPaise: 875_000, expiresAt: deadline.toISOString(), note: "Canada service fee" };
    await admin.goto(`${origin}${adminPath}`);
    await link(admin, "Visa Applicant · Canada · Study permit").click();
    await admin.getByLabel("Quote amount in rupees").fill("8750");
    await admin.getByLabel("Quote expiry (your local time)").fill(new Date(deadline.getTime() - deadline.getTimezoneOffset() * 60_000).toISOString().slice(0, 16));
    await admin.getByLabel("Quote note").fill(quoteInput.note);
    await button(admin, "Issue quote").click();
    await admin.getByText("Quote issued.", { exact: true }).waitFor();
    await student.reload();
    await button(student, "Accept quote and continue to payment").click();
    await button(student, "Pay with Razorpay").click();
    await student.getByRole("dialog", { name: "Simulated Razorpay Checkout" }).waitFor();
    const quoted = await own("get", personal, undefined, 200);
    const orderPath = `/visa-orders/${quoted.quote.orderId}`;
    assert.equal((await own("post", "/visa-orders", { caseId: record.id, quoteId: quoted.quote.id }, 200)).id, quoted.quote.orderId);
    assert.equal((await staff("post", `${adminCase}/quotes`, quoteInput, 409)).code, "VISA_QUOTE_LOCKED");
    await other("get", orderPath, undefined, 404);
    const orderId = await student.evaluate(() => window.qaCheckout.order_id);
    assert.equal(gateway.orders.get(orderId).amount, quoteInput.amountPaise);
    await button(student, "Close checkout").click();
    const payment = gateway.authorize(orderId);
    const paid = gateway.capture(payment);
    await gateway.webhook(origin, "visa-paid", "order.paid", { payment: { entity: payment }, order: { entity: paid } });
    await button(student, "Check payment status").click();
    await link(student, "View visa case").click();
    await student.getByLabel("File for Admission letter").waitFor();
    await checkAccessibility(student, "Education visa document checklist");
    assert.equal((await staff("patch", `${adminCase}/status`, { status: "submitted" }, 409)).code, "VISA_DOCUMENTS_INCOMPLETE");

    const pdf = Buffer.from("%PDF-1.4\nSynthetic admission document\n%%EOF");
    const permit = await own("post", "/documents/upload-intents", { itemId: item.id }, 200);
    await other("post", permit.path, pdf, 404, "application/pdf");
    await own("post", permit.path, Buffer.alloc(5 * 1024 * 1024 + 1), 413, "application/pdf");
    await own("post", permit.path, Buffer.from("plain text"), 415, "application/pdf");
    await own("post", permit.path, Buffer.from("%PDF-1.7 scanner-flag"), 422, "application/pdf");
    await own("post", permit.path, Buffer.from("%PDF-1.7 scanner-refused"), 503, "application/pdf");
    assert.deepEqual(await readdir(directory), []);
    await student.getByLabel("File for Admission letter").setInputFiles({ name: "synthetic.pdf", mimeType: "application/pdf", buffer: pdf });
    const upload = button(student, "Upload Admission letter");
    const uploadRequest = /\/api\/v1\/documents\/[a-f0-9]+\/upload\?permit=/;
    const releaseUpload = Promise.withResolvers();
    await student.route(uploadRequest, async (route) => {
      await releaseUpload.promise;
      await route.continue();
    }, { times: 1 });
    const started = student.waitForRequest(uploadRequest);
    try {
      await upload.click();
      await started;
      assert.ok(await upload.isDisabled(), "The upload button stays disabled while the network is delayed");
    } finally {
      releaseUpload.resolve();
    }
    await student.getByText("Document uploaded for review.", { exact: true }).waitFor();
    assert.deepEqual(received.at(-1), pdf);
    const [key] = await readdir(directory);
    assert.equal((await readFile(join(directory, key))).includes(pdf), false);
    await own("post", permit.path, pdf, 403, "application/pdf");
    const getIntent = `/documents/${item.id}/download-intents`;
    const staffPermit = await staff("post", getIntent, {}, 200);
    assert.deepEqual(await staff("get", staffPermit.path, undefined, 200), pdf);
    await own("get", staffPermit.path, undefined, 403);
    await other("post", getIntent, {}, 404);
    await other("get", staffPermit.path, undefined, 404);
    assert.equal((await fetch(`${api}${staffPermit.path}`)).status, 401);
    const userPermit = await own("post", getIntent, {}, 200);
    assert.ok(Date.parse(userPermit.expiresAt) <= Date.now() + 5 * 60_000);
    assert.deepEqual(await own("get", userPermit.path, undefined, 200), pdf);
    const [{ _id: ownerId }] = await sql`SELECT _id FROM users WHERE email = 'visa-student@example.test'`;
    const clock = Date.now;
    let expiredPermit;
    try {
      Date.now = () => clock() - 6 * 60_000;
      expiredPermit = store.permit("download", ownerId, item.id, key);
    } finally {
      Date.now = clock;
    }
    await own("get", expiredPermit.path, undefined, 403);

    const staleReview = await adminContext.newPage();
    staleReview.setDefaultTimeout(10_000);
    await staleReview.goto(admin.url());
    await staleReview.getByRole("combobox", { name: /^Review Admission letter/ }).selectOption("accepted");
    await admin.reload();
    await admin.getByRole("combobox", { name: /^Review Admission letter/ }).selectOption("changes_requested");
    await admin.getByLabel("Review note for Admission letter").fill("Please include page two.");
    await button(admin, "Save review for Admission letter").click();
    await admin.getByText("Document review saved.", { exact: true }).waitFor();
    await student.reload();
    await student.getByText("Please include page two.", { exact: true }).waitFor();
    const replacement = Buffer.from("%PDF-1.4\nSynthetic replacement document\n%%EOF");
    await student.getByLabel("File for Admission letter").setInputFiles({ name: "replacement.pdf", mimeType: "application/pdf", buffer: replacement });
    await button(student, "Upload Admission letter").click();
    await student.getByText("Document uploaded for review.", { exact: true }).waitFor();
    assert.equal((await readdir(directory)).length, 1);
    await own("get", userPermit.path, undefined, 403);
    const reviewResponse = staleReview.waitForResponse((response) =>
      response.request().method() === "PATCH" && response.url() === `${api}${adminCase}/checklist/${item.id}`);
    await button(staleReview, "Save review for Admission letter").click();
    assert.equal((await reviewResponse).status(), 409, "An approval from the prior document revision must be rejected");
    await staleReview.getByText("The document changed or has already been reviewed. Reload the case before reviewing it.", { exact: true }).waitFor();
    await staleReview.close();
    await admin.reload();
    await admin.getByRole("combobox", { name: /^Review Admission letter/ }).selectOption("accepted");
    await button(admin, "Save review for Admission letter").click();
    await admin.getByText("Required · Accepted", { exact: true }).waitFor();
    await button(admin, "Record application submission").click();
    await admin.getByLabel("Visa decision").fill("The decision was recorded by staff.");
    await button(admin, "Record visa decision").click();
    await admin.getByText("Visa status recorded.", { exact: true }).waitFor();
    const decided = await own("get", personal, undefined, 200);
    assert.deepEqual(decided.history.map(({ status }) => status), ["requested", "quoted", "active", "submitted", "decided"]);
    assert.equal(decided.status, "decided");

    const pendingCase = await other("post", `${root}/requests`, { offeringId: second.id }, 201);
    const pendingAdmin = `${adminPath}/cases/${pendingCase.id}`;
    const oldQuote = (await staff("post", `${pendingAdmin}/quotes`, { ...quoteInput, amountPaise: 910_000 }, 201)).quote;
    const oldOrder = await other("post", "/visa-orders", { caseId: pendingCase.id, quoteId: oldQuote.id }, 200);
    const oldPaymentPath = `/visa-orders/${oldOrder.id}/payment`;
    const oldProvider = await other("post", oldPaymentPath, {}, 200);
    await sql`UPDATE education_visa_quotes SET expires_at = now() - interval '1 minute' WHERE _id = ${oldQuote.id}`;
    await other("post", oldPaymentPath, {}, 409);
    const freshQuote = (await staff("post", `${pendingAdmin}/quotes`, { ...quoteInput, amountPaise: 920_055 }, 201)).quote;
    const freshOrder = await other("post", "/visa-orders", { caseId: pendingCase.id, quoteId: freshQuote.id }, 200);
    assert.equal(freshOrder.pricing.totalPaise, 920_055);
    await outsider.goto(`${origin}${root}/my/${pendingCase.id}`);
    await outsider.getByText("₹9,200.55", { exact: true }).waitFor();
    gateway.capture(gateway.authorize(oldProvider.orderId));
    const late = await other("post", `${oldPaymentPath}/reconcile`, {}, 200);
    assert.equal(late.status, "refund_pending");
    const withReplacement = await other("get", `${mine}/${pendingCase.id}`, undefined, 200);
    assert.equal(withReplacement.quote.id, freshQuote.id);
    assert.equal(withReplacement.payments.find(({ orderId }) => orderId === oldOrder.id).status, "refund_pending");
    assert.equal((await other("post", `${mine}/${pendingCase.id}/cancel`, {}, 200)).status, "cancelled");
    await other("post", `/visa-orders/${freshOrder.id}/payment`, {}, 409);

    if (process.env.TIG_E2E_VISA_RESTORE === "1") {
      const originalMethods = { ...store };
      const originalOrder = await own("get", orderPath, undefined, 200);
      const version = await rehearseVisaRestore({
        source: sql,
        originalDocuments: directory,
        verify: async (restoredDirectory) => {
          Object.assign(store, createVisaDocumentStore({ ...storageOptions, directory: restoredDirectory }));
          try {
            const restoredCase = await own("get", personal, undefined, 200);
            assert.deepEqual(restoredCase.history, decided.history);
            assert.equal(restoredCase.status, "decided");
            const restoredOrder = await own("get", orderPath, undefined, 200);
            assert.equal(restoredOrder.status, originalOrder.status);
            assert.deepEqual(restoredOrder.pricing, originalOrder.pricing);
            const restoredPermit = await own("post", getIntent, {}, 200);
            assert.deepEqual(await own("get", restoredPermit.path, undefined, 200), replacement);
            await other("post", getIntent, {}, 404);
            await other("get", restoredPermit.path, undefined, 404);
          } finally {
            Object.assign(store, originalMethods);
          }
        },
      });
      t.diagnostic(`Restored migration ${version}, the paid visa case, its encrypted document, and download permissions.`);
    }
  } finally {
    await browser.close();
  }
});
