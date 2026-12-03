import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { checkAccessibility } from "./accessibility.mjs";
import { setup } from "./phase-one-fixture.mjs";
import { interceptCheckout } from "./razorpay-simulator.mjs";

const password = "Synthetic Study in India QA password";
const catalog = "/study-in-india";
const mine = "/me/study-in-india";
const management = "/admin/study-in-india";
const button = (page, name) => page.getByRole("button", { name, exact: true });
const link = (page, name) => page.getByRole("link", { name, exact: true });

test("Study in India discovers colleges and tracks paid applications separately from Study Abroad", { timeout: 120_000 }, async (t) => {
  const { origin, gateway, sql, staffAccount, verificationLink } = await setup(t);
  const api = `${origin}/api/v1`;
  const browser = await chromium.launch({ executablePath: process.env.TIG_E2E_BROWSER_EXECUTABLE });
  try {
    const admin = await browser.newPage({ reducedMotion: "reduce" });
    const student = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
    await interceptCheckout(student);
    for (const page of [admin, student]) page.setDefaultTimeout(10_000);
    async function login(page, email) {
      await page.goto(`${origin}/login`);
      await page.getByLabel("Email address").fill(email);
      await page.getByLabel("Password", { exact: true }).fill(password);
      await button(page, "Sign in").click();
    }
    async function caller(page) {
      const csrf = await page.request.get(`${api}/auth/csrf`);
      const headers = { Origin: origin, "X-CSRF-Token": (await csrf.json()).data.token };
      return async (method, path, data, status) => {
        const response = await page.request[method](`${api}${path}`, { headers, data });
        const body = await response.json();
        assert.equal(response.status(), status, JSON.stringify(body));
        return body.data ?? body.error;
      };
    }
    const adminEmail = "india-admin@example.test";
    const totp = await staffAccount(adminEmail, password);
    await login(admin, adminEmail);
    await admin.getByLabel("Authenticator code").fill(totp.generate());
    await button(admin, "Verify and sign in").click();
    await link(admin, "Administration").click();
    await link(admin, "Manage Study in India").click();
    const staff = await caller(admin);

    const studentEmail = "india-student@example.test";
    await student.goto(`${origin}/register`);
    await student.getByLabel("Email address").fill(studentEmail);
    await button(student, "Send verification link").click();
    await student.goto(await verificationLink(studentEmail));
    await student.getByLabel("Name", { exact: true }).fill("Admission Applicant");
    await student.getByLabel("Password", { exact: true }).fill(password);
    await button(student, "Verify and create account").click();
    await student.getByText("Your account is ready. You can sign in now.", { exact: true }).waitFor();
    await login(student, studentEmail);
    await student.getByRole("heading", { name: "Membership exam", exact: true }).waitFor();
    const call = await caller(student);
    await call("get", `${management}/offerings`, undefined, 403);

    const deadline = new Date(Date.now() + 5 * 86_400_000);
    const draft = {
      university: "Example Pune College", program: "BSc Statistics", description: "Admission support for the undergraduate statistics program.",
      deadline: deadline.toISOString(),
      admission: { city: "Pune", state: "Maharashtra", eligibility: "Class 12 with mathematics.", guidance: "Prepare your transcripts and complete the college application form." },
      checklist: [{ label: "Class 12 transcript", required: true }],
    };
    await link(admin, "Create offering").click();
    await admin.getByLabel("College", { exact: true }).fill(draft.university);
    await admin.getByLabel("City").fill(draft.admission.city);
    await admin.getByLabel("State or union territory").fill(draft.admission.state);
    await admin.getByLabel("Application deadline (your local time)").fill(
      new Date(deadline.getTime() - deadline.getTimezoneOffset() * 60_000).toISOString().slice(0, 16),
    );
    await admin.getByLabel("Program").fill(draft.program);
    await admin.getByLabel("Description").fill(draft.description);
    await admin.getByLabel("Admission eligibility").fill(draft.admission.eligibility);
    await admin.getByLabel("Guidance for paid applicants").fill(draft.admission.guidance);
    await admin.getByLabel("Document 1").fill(draft.checklist[0].label);
    await button(admin, "Create draft offering").click();
    await button(admin, "Publish offering").waitFor();
    const [offering] = await staff("get", `${management}/offerings`, undefined, 200);
    const offeringPath = `${management}/offerings/${offering.id}`;
    await call("get", `${catalog}/${offering.id}`, undefined, 404);
    await button(admin, "Publish offering").click();
    await admin.getByText("Offering published.", { exact: true }).waitFor();
    const publicOffer = await call("get", `${catalog}/${offering.id}`, undefined, 200);
    assert.deepEqual([publicOffer.country, publicOffer.pricePaise, publicOffer.admission.guidance], ["India", 200_000, undefined]);
    await call("get", `/study-abroad/${offering.id}`, undefined, 404);
    const overseas = await staff("post", "/admin/study-abroad/offerings", {
      university: "Example Overseas University", country: "Canada", program: "BSc Statistics", description: draft.description, checklist: draft.checklist,
    }, 201);
    await staff("patch", `/admin/study-abroad/offerings/${overseas.id}`, { status: "published" }, 200);
    await call("post", `${catalog}/requests`, { offeringId: overseas.id }, 404);
    assert.deepEqual((await call("get", `${catalog}?q=statistics&state=maharashtra`, undefined, 200)).map(({ id }) => id), [offering.id]);
    assert.deepEqual(await call("get", `${catalog}?state=Kerala`, undefined, 200), []);

    await student.goto(`${origin}${catalog}`);
    await student.getByRole("searchbox", { name: "College, program, or city" }).fill("Pune");
    await student.getByLabel("State or union territory").fill("Kerala");
    await button(student, "Search colleges").click();
    await student.getByText("No colleges match your search.", { exact: true }).waitFor();
    await student.getByLabel("State or union territory").fill("Maharashtra");
    await button(student, "Search colleges").click();
    await link(student, `${draft.university} · ${draft.program}`).click();
    await student.getByText("₹2,000 Study in India service fee", { exact: true }).waitFor();
    await student.getByText(draft.admission.eligibility, { exact: true }).waitFor();
    await checkAccessibility(student, "Study in India offering");
    await button(student, "Start admission application").click();
    await button(student, "Pay with Razorpay").waitFor();
    const [record] = await call("get", mine, undefined, 200);
    const personal = `${mine}/${record.id}`;
    const order = `/study-in-india-orders/${record.orderId}`;
    const staffCase = `/staff/study-in-india/cases/${record.id}`;
    const duplicate = await call("post", `${catalog}/requests`, { offeringId: offering.id }, 201);
    assert.deepEqual([duplicate.id, duplicate.orderId], [record.id, record.orderId]);
    assert.equal(record.admission.guidance, undefined);
    await call("get", `/me/study-abroad/${record.id}`, undefined, 404);
    await call("post", `/me/study-abroad/${record.id}/cancel`, {}, 404);
    await call("get", `/study-abroad-orders/${record.orderId}`, undefined, 404);
    await staff("get", order, undefined, 404);
    await staff("patch", `/staff/study-abroad/cases/${record.id}/milestone`, { milestone: "ready_to_apply" }, 404);
    await call("put", `${personal}/checklist/${record.checklist[0].id}`, { ready: true }, 409);

    await button(student, "Pay with Razorpay").click();
    await student.getByRole("dialog", { name: "Simulated Razorpay Checkout" }).waitFor();
    const providerId = await student.evaluate(() => window.qaCheckout.order_id);
    assert.equal(gateway.orders.get(providerId).amount, 200_000);
    await button(student, "Close checkout").click();
    const failure = gateway.authorize(providerId);
    failure.status = "failed";
    await gateway.webhook(origin, "india-failure", "payment.failed", { payment: { entity: failure } });
    await button(student, "Check payment status").click();
    await student.getByText("Razorpay reported a failed payment. You can try again.", { exact: true }).waitFor();
    const payment = gateway.authorize(providerId);
    const paid = gateway.capture(payment);
    const captureEvent = { payment: { entity: payment }, order: { entity: paid } };
    await gateway.webhook(origin, "india-payment", "order.paid", captureEvent);
    await gateway.webhook(origin, "india-payment", "order.paid", captureEvent);
    await gateway.webhook(origin, "india-payment-second-event", "order.paid", captureEvent);
    assert.equal((await call("get", personal, undefined, 200)).history.filter(({ event }) => event === "payment_confirmed").length, 1);
    await button(student, "Check payment status").click();
    await student.getByText("₹2,000 · Paid · Test mode", { exact: true }).waitFor();
    await link(student, "View admission application").click();
    await student.getByText(draft.admission.guidance, { exact: true }).waitFor();
    await staff("put", offeringPath, { ...draft, admission: { ...draft.admission, guidance: "Updated guidance for later applications." } }, 200);
    assert.equal((await call("get", personal, undefined, 200)).admission.guidance, draft.admission.guidance);
    assert.equal((await staff("patch", `${staffCase}/milestone`, { milestone: "ready_to_apply" }, 409)).code, "STUDY_ABROAD_DOCUMENTS_INCOMPLETE");
    await button(student, "Mark Class 12 transcript as ready").click();
    await student.getByText("Required · Ready for review", { exact: true }).waitFor();
    await admin.goto(`${origin}${management}/cases`);
    await link(admin, `Admission Applicant · ${draft.university} · ${draft.program}`).click();
    await admin.getByRole("combobox", { name: /^Review Class 12 transcript/ }).selectOption("accepted");
    await button(admin, "Save review for Class 12 transcript").click();
    await admin.getByText("Required · Accepted", { exact: true }).waitFor();
    await button(admin, "Mark ready to apply").click();
    await button(admin, "Record application submission").click();
    await admin.getByLabel("Admission decision").fill("The college issued an admission offer.");
    await button(admin, "Record admission decision").click();
    await button(admin, "Mark case complete").click();
    await admin.getByText("Completed · Case completed", { exact: true }).waitFor();
    await student.reload();
    await student.getByText("The college issued an admission offer.", { exact: true }).waitFor();
    assert.equal((await call("get", personal, undefined, 200)).status, "completed");

    const pending = await staff("post", `${catalog}/requests`, { offeringId: offering.id }, 201);
    const pendingOrder = `/study-in-india-orders/${pending.orderId}`;
    const opened = await staff("post", `${pendingOrder}/payment`, {}, 200);
    await sql`UPDATE study_abroad_offerings SET deadline = now() - interval '1 minute' WHERE _id = ${offering.id}`;
    assert.equal((await call("get", `${catalog}/${offering.id}`, undefined, 200)).acceptingApplications, false);
    await staff("post", `${catalog}/requests`, { offeringId: offering.id }, 409);
    await staff("post", `${pendingOrder}/payment`, {}, 409);
    assert.equal((await staff("post", `${mine}/${pending.id}/cancel`, {}, 200)).status, "cancelled");
    gateway.capture(gateway.authorize(opened.orderId));
    assert.equal((await staff("post", `${pendingOrder}/payment/reconcile`, {}, 200)).status, "refund_pending");
    await staff("patch", offeringPath, { status: "archived" }, 200);
    await call("get", `${catalog}/${offering.id}`, undefined, 404);
    assert.equal((await call("get", personal, undefined, 200)).status, "completed");
  } finally {
    await browser.close();
  }
});
