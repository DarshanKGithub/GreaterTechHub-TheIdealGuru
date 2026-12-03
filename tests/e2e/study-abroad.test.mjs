import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { checkAccessibility } from "./accessibility.mjs";
import { setup } from "./phase-one-fixture.mjs";
import { interceptCheckout } from "./razorpay-simulator.mjs";

const password = "Synthetic study abroad QA password";
const catalog = "/study-abroad";
const mine = "/me/study-abroad";
const adminPath = "/admin/study-abroad";
const staffPath = "/staff/study-abroad";
const button = (page, name) => page.getByRole("button", { name, exact: true });
const link = (page, name) => page.getByRole("link", { name, exact: true });

test("Study Abroad activates the ₹20,000 case and tracks assigned review, milestones and refunds", { timeout: 120_000 }, async (t) => {
  const { origin, sql, gateway, staffAccount, verificationLink } = await setup(t);
  const api = `${origin}/api/v1`;
  const browser = await chromium.launch({ executablePath: process.env.TIG_E2E_BROWSER_EXECUTABLE });
  try {
    const admin = await browser.newPage();
    const student = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const manager = await browser.newPage();
    await interceptCheckout(student);
    for (const page of [admin, student, manager]) page.setDefaultTimeout(10_000);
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
    }
    async function caller(page) {
      const csrf = await page.request.get(`${api}/auth/csrf`);
      const headers = { Origin: origin, "X-CSRF-Token": (await csrf.json()).data.token };
      return async (method, url, data, expected) => {
        const response = await page.request[method](`${api}${url}`, { headers, data });
        const body = await response.json();
        assert.equal(response.status(), expected, JSON.stringify(body));
        return body.data ?? body.error;
      };
    }
    const adminEmail = "study-abroad-admin@example.test";
    const studentEmail = "study-abroad-student@example.test";
    const managerEmail = "study-abroad-manager@example.test";
    const authenticator = await staffAccount(adminEmail, password);
    await login(admin, adminEmail);
    await admin.getByLabel("Authenticator code").fill(authenticator.generate());
    await button(admin, "Verify and sign in").click();
    await link(admin, "Administration").click();
    await link(admin, "Manage Study Abroad").click();
    await register(student, studentEmail, "Study Applicant");
    await login(student, studentEmail);
    await student.getByRole("heading", { name: "Membership exam", exact: true }).waitFor();
    await register(manager, managerEmail, "Assigned Counsellor");
    await sql`UPDATE users SET roles = ARRAY['student', 'counsellor']::text[] WHERE email = ${managerEmail}`;
    await login(manager, managerEmail);
    await link(manager, "Assigned Study Abroad cases").waitFor();
    const adminCall = await caller(admin);
    const call = await caller(student);
    const managerCall = await caller(manager);
    await call("get", `${staffPath}/cases`, undefined, 403);
    await managerCall("get", `${adminPath}/offerings`, undefined, 403);
    assert.deepEqual(await managerCall("get", `${staffPath}/cases`, undefined, 200), []);

    const draft = {
      university: "Example International University", country: "Canada", program: "MSc Data Science",
      description: "Application guidance for the MSc Data Science program.",
      checklist: [{ label: "Academic transcript", required: true }, { label: "Portfolio", required: false }],
    };
    await link(admin, "Create offering").click();
    await admin.getByLabel("University").fill(draft.university);
    await admin.getByLabel("Country").fill(draft.country);
    await admin.getByLabel("Program").fill(draft.program);
    await admin.getByLabel("Description").fill(draft.description);
    await admin.getByLabel("Document 1").fill(draft.checklist[0].label);
    await button(admin, "Add checklist item").click();
    await admin.getByLabel("Document 2").fill(draft.checklist[1].label);
    await admin.getByRole("checkbox", { name: "Required for document clearance" }).nth(1).uncheck();
    await button(admin, "Create draft offering").click();
    await button(admin, "Publish offering").waitFor();
    const [offering] = await adminCall("get", `${adminPath}/offerings`, undefined, 200);
    await call("get", `${catalog}/${offering.id}`, undefined, 404);
    await call("post", `${catalog}/requests`, { offeringId: offering.id }, 404);
    await button(admin, "Publish offering").click();
    await admin.getByText("Offering published.", { exact: true }).waitFor();
    const published = await call("get", `${catalog}/${offering.id}`, undefined, 200);
    assert.equal(published.pricePaise, 2_000_000);
    assert.deepEqual(published.checklist, draft.checklist);

    await student.goto(`${origin}${catalog}`);
    await student.getByRole("combobox", { name: /^Country/ }).selectOption("Canada");
    await link(student, `${draft.university} · ${draft.program}`).click();
    await student.getByText("₹20,000 Study Abroad service fee", { exact: true }).waitFor();
    await checkAccessibility(student, "Study Abroad university selection");
    await button(student, "Start Study Abroad case").click();
    await button(student, "Pay with Razorpay").waitFor();
    const [caseRecord] = await call("get", mine, undefined, 200);
    const input = { offeringId: offering.id };
    const repeated = await Promise.all([
      call("post", `${catalog}/requests`, input, 201), call("post", `${catalog}/requests`, input, 201),
    ]);
    assert.deepEqual(repeated.map(({ id }) => id), [caseRecord.id, caseRecord.id]);
    assert.deepEqual(repeated.map(({ orderId }) => orderId), [caseRecord.orderId, caseRecord.orderId]);
    const recordPath = `${mine}/${caseRecord.id}`;
    const staffCase = `${staffPath}/cases/${caseRecord.id}`;
    const orderPath = `/study-abroad-orders/${caseRecord.orderId}`;
    const [transcript] = caseRecord.checklist;
    assert.equal((await call("put", `${recordPath}/checklist/${transcript.id}`, { ready: true }, 409)).code, "STUDY_ABROAD_CASE_INACTIVE");
    await managerCall("get", recordPath, undefined, 404);
    await managerCall("get", staffCase, undefined, 404);
    await managerCall("get", orderPath, undefined, 404);

    await button(student, "Pay with Razorpay").click();
    await student.getByRole("dialog", { name: "Simulated Razorpay Checkout" }).waitFor();
    const providerId = await student.evaluate(() => window.qaCheckout.order_id);
    assert.equal(gateway.orders.get(providerId).amount, 2_000_000);
    await button(student, "Close checkout").click();
    const failure = gateway.authorize(providerId);
    failure.status = "failed";
    await gateway.webhook(origin, "study-abroad-failure", "payment.failed", { payment: { entity: failure } });
    await button(student, "Check payment status").click();
    await student.getByText("Razorpay reported a failed payment. You can try again.", { exact: true }).waitFor();
    await button(student, "Pay with Razorpay").click();
    await student.getByRole("dialog", { name: "Simulated Razorpay Checkout" }).waitFor();
    assert.equal(await student.evaluate(() => window.qaCheckout.order_id), providerId);
    const payment = gateway.authorize(providerId);
    await student.evaluate((value) => { window.qaConfirmation = value; }, gateway.checkoutConfirmation(payment));
    await button(student, "Return payment confirmation").click();
    await student.getByText("Waiting for Razorpay to confirm payment.", { exact: true }).waitFor();
    assert.equal((await call("get", recordPath, undefined, 200)).status, "awaiting_payment");
    const paid = gateway.capture(payment);
    await gateway.webhook(origin, "study-abroad-capture", "order.paid", { payment: { entity: payment }, order: { entity: paid } });
    await button(student, "Check payment status").click();
    await student.getByText("₹20,000 · Paid · Test mode", { exact: true }).waitFor();
    await link(student, "View study abroad case").click();
    await student.getByText("A case manager will be assigned.", { exact: true }).waitFor();
    await checkAccessibility(student, "Study Abroad checklist");

    await adminCall("put", `${adminPath}/offerings/${offering.id}`, {
      ...draft, checklist: [{ label: "New checklist requirement", required: true }],
    }, 200);
    assert.deepEqual((await call("get", recordPath, undefined, 200)).checklist.map(({ label, required }) => ({ label, required })), draft.checklist);
    assert.equal((await adminCall("patch", `${staffCase}/milestone`, { milestone: "ready_to_apply" }, 409)).code, "STUDY_ABROAD_MILESTONE_UNAVAILABLE");
    const [staffManager] = await adminCall("get", `${adminPath}/managers`, undefined, 200);
    await admin.goto(`${origin}${adminPath}/cases`);
    await link(admin, `Study Applicant · ${draft.university} · ${draft.program}`).click();
    await admin.getByRole("combobox", { name: /^Case manager/ }).selectOption(staffManager.id);
    await button(admin, "Assign case manager").click();
    await admin.getByText("Case manager assigned.", { exact: true }).waitFor();
    await link(manager, "Assigned Study Abroad cases").click();
    await link(manager, `Study Applicant · ${draft.university} · ${draft.program}`).click();
    assert.equal((await managerCall("patch", `${staffCase}/milestone`, { milestone: "submitted" }, 409)).code, "STUDY_ABROAD_MILESTONE_UNAVAILABLE");
    assert.equal((await managerCall("patch", `${staffCase}/milestone`, { milestone: "ready_to_apply" }, 409)).code, "STUDY_ABROAD_DOCUMENTS_INCOMPLETE");
    await student.reload();
    await student.getByText("Case manager · Assigned Counsellor", { exact: true }).waitFor();
    await button(student, "Mark Academic transcript as ready").click();
    await student.getByText("Required · Ready for review", { exact: true }).waitFor();
    await manager.reload();
    await manager.getByRole("combobox", { name: /^Review Academic transcript/ }).selectOption("changes_requested");
    await manager.getByLabel("Review note for Academic transcript").fill("Please include the final semester.");
    await button(manager, "Save review for Academic transcript").click();
    await manager.getByText("Checklist review saved.", { exact: true }).waitFor();
    await student.reload();
    await student.getByText("Please include the final semester.", { exact: true }).waitFor();
    await button(student, "Mark Academic transcript as ready").click();
    await student.getByText("Required · Ready for review", { exact: true }).waitFor();
    await manager.reload();
    await manager.getByRole("combobox", { name: /^Review Academic transcript/ }).selectOption("accepted");
    await button(manager, "Save review for Academic transcript").click();
    await manager.getByText("Required · Accepted", { exact: true }).waitFor();
    await button(manager, "Mark ready to apply").click();
    await button(manager, "Record application submission").click();
    await manager.getByLabel("University decision").fill("The university issued a conditional offer.");
    await button(manager, "Record university decision").click();
    await button(manager, "Mark case complete").click();
    await manager.getByText("Completed · Case completed", { exact: true }).waitFor();
    await student.reload();
    await student.getByText("The university issued a conditional offer.", { exact: true }).waitFor();
    const completed = await call("get", recordPath, undefined, 200);
    assert.deepEqual(completed.history.map(({ event }) => event), [
      "requested", "payment_confirmed", "manager_assigned", "ready_to_apply", "submitted", "decision_recorded", "completed",
    ]);
    assert.equal(completed.checklist[1].status, "pending");
    assert.equal((await call("post", `${recordPath}/cancel`, {}, 409)).code, "STUDY_ABROAD_CANCELLATION_UNAVAILABLE");

    const cancelled = await managerCall("post", `${catalog}/requests`, input, 201);
    const cancelOrder = `/study-abroad-orders/${cancelled.orderId}`;
    const upstream = await managerCall("post", `${cancelOrder}/payment`, {}, 200);
    gateway.capture(gateway.authorize(upstream.orderId));
    await managerCall("post", `${cancelOrder}/payment/reconcile`, {}, 200);
    await managerCall("get", `${staffPath}/cases/${cancelled.id}`, undefined, 404);
    const cancelledView = await managerCall("post", `${mine}/${cancelled.id}/cancel`, {}, 200);
    assert.equal(cancelledView.status, "cancelled");
    assert.equal((await managerCall("get", cancelOrder, undefined, 200)).status, "refund_pending");

    const replacement = await managerCall("post", `${catalog}/requests`, input, 201);
    assert.notEqual(replacement.id, cancelled.id);
    const replacementOrder = `/study-abroad-orders/${replacement.orderId}`;
    const opened = await managerCall("post", `${replacementOrder}/payment`, {}, 200);
    await admin.goto(`${origin}${adminPath}/${offering.id}`);
    await button(admin, "Archive offering").click();
    await admin.getByText("Offering archived.", { exact: true }).waitFor();
    await call("get", `${catalog}/${offering.id}`, undefined, 404);
    assert.equal((await managerCall("post", `${replacementOrder}/payment`, {}, 409)).code, "STUDY_ABROAD_PAYMENT_UNAVAILABLE");
    await managerCall("post", `${mine}/${replacement.id}/cancel`, {}, 200);
    const late = gateway.authorize(opened.orderId);
    gateway.capture(late);
    const result = await managerCall("post", `${replacementOrder}/payment/reconcile`, {}, 200);
    assert.deepEqual([result.status, result.studyCase.status], ["refund_pending", "cancelled"]);
    assert.ok((await adminCall("get", "/finance/payment-review", undefined, 200)).some(({ id }) => id === replacement.orderId));
    late.status = "refunded";
    late.amount_refunded = late.amount;
    await gateway.webhook(origin, "study-abroad-refund", "refund.processed", {
      payment: { entity: late },
      refund: { entity: { id: "rfnd_studyabroad", payment_id: late.id, amount: late.amount, currency: "INR", status: "processed" } },
    });
    assert.equal((await managerCall("get", replacementOrder, undefined, 200)).studyCase.status, "refunded");
    assert.equal((await call("get", recordPath, undefined, 200)).status, "completed");
  } finally {
    await browser.close();
  }
});
