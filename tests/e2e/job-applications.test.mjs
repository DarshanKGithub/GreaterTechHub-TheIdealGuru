import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { checkAccessibility } from "./accessibility.mjs";
import { setup } from "./phase-one-fixture.mjs";
import { interceptCheckout } from "./razorpay-simulator.mjs";

const password = "Synthetic jobs QA password";
const catalog = "/job-applications";
const mine = "/me/job-applications";
const adminPath = "/admin/job-applications";
const consent = "job-application-v1";
const button = (page, name) => page.getByRole("button", { name, exact: true });
const link = (page, name) => page.getByRole("link", { name, exact: true });

test("Job Applications activate paid credits, share consented resume copies, and track outcomes", { timeout: 120_000 }, async (t) => {
  const { origin, sql, gateway, exams, staffAccount, verificationLink } = await setup(t);
  const api = `${origin}/api/v1`;
  const browser = await chromium.launch({ executablePath: process.env.TIG_E2E_BROWSER_EXECUTABLE });
  try {
    const admin = await browser.newPage({ reducedMotion: "reduce" });
    const applicant = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
    const other = await browser.newPage({ reducedMotion: "reduce" });
    await interceptCheckout(applicant);
    for (const page of [admin, applicant, other]) page.setDefaultTimeout(10_000);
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
    async function caller(page) {
      const csrf = await page.request.get(`${api}/auth/csrf`);
      const headers = { Origin: origin, "X-CSRF-Token": (await csrf.json()).data.token };
      return async (method, url, data, statuses) => {
        const response = await page.request[method](`${api}${url}`, { headers, data });
        const body = await response.json();
        assert.ok([statuses].flat().includes(response.status()), JSON.stringify(body));
        return body.data ?? body.error;
      };
    }
    const adminEmail = "job-admin@example.test";
    const totp = await staffAccount(adminEmail, password);
    await login(admin, adminEmail);
    await admin.getByLabel("Authenticator code").fill(totp.generate());
    await button(admin, "Verify and sign in").click();
    await link(admin, "Administration").click();
    await link(admin, "Manage job applications").click();
    await register(applicant, "job-applicant@example.test", "Job Applicant");
    await register(other, "job-other@example.test", "Other Applicant");
    const adminCall = await caller(admin);
    const call = await caller(applicant);
    const otherCall = await caller(other);
    await call("get", `${adminPath}/requests`, undefined, 403);
    const schoolExam = exams.find(({ category }) => category === "school");
    for (const customer of [call, otherCall]) {
      const attempt = await customer("post", `/exams/${schoolExam.id}/attempts`, {}, 200);
      await customer("post", `/attempts/${attempt.id}/submit`, { revision: 0 }, 200);
      const quote = await customer("post", "/quotes", { attemptId: attempt.id }, 200);
      const order = await customer("post", "/orders", { quoteId: quote.id }, 200);
      const checkout = await customer("post", `/orders/${order.id}/payment`, {}, 200);
      const payment = gateway.authorize(checkout.orderId);
      const paid = gateway.capture(payment);
      await gateway.webhook(origin, `membership-${order.id}`, "order.paid", { payment: { entity: payment }, order: { entity: paid } });
    }

    const mainTitle = "Starter applications";
    const description = "Apply to 10 companies using a single package.";
    await admin.getByRole("combobox", { name: /^Package option/ }).selectOption("10-companies");
    await admin.getByLabel("Package title").fill(mainTitle);
    await admin.getByLabel("Description").fill(description);
    await button(admin, "Create draft package").click();
    await admin.getByText("Draft package created.", { exact: true }).waitFor();
    const [main] = await adminCall("get", `${adminPath}/packages`, undefined, 200);
    await call("get", `${catalog}/${main.id}`, undefined, 404);
    await button(admin, `Publish ${mainTitle}`).click();
    await admin.getByText("Package published.", { exact: true }).waitFor();
    const duplicate = await adminCall("post", `${adminPath}/packages`, { title: "Duplicate", description, option: "10-companies" }, 201);
    assert.equal((await adminCall("patch", `${adminPath}/packages/${duplicate.id}`, { status: "published" }, 409)).code, "JOB_PACKAGE_OPTION_PUBLISHED");
    await adminCall("post", `${adminPath}/packages`, { title: "Missing validity", description, option: "unlimited" }, 400);

    const resume = await call("post", "/resumes", { title: "Original research resume" }, 201);
    const otherResume = await otherCall("post", "/resumes", { title: "Other applicant resume" }, 201);
    await applicant.goto(`${origin}${catalog}`);
    await link(applicant, mainTitle).click();
    await button(applicant, "Continue to payment").click();
    await button(applicant, "Pay with Razorpay").waitFor();
    const { orders: [order] } = await call("get", mine, undefined, 200);
    assert.equal((await call("post", "/job-package-orders", { packageId: main.id }, 200)).id, order.id);
    const orderPath = `/job-package-orders/${order.id}`;
    const request = { orderId: order.id, company: "Cedar Labs", role: "Research assistant", resumeId: resume.id, resumeRevision: 0, consent };
    await otherCall("get", orderPath, undefined, 404);
    assert.equal((await call("post", `${catalog}/requests`, request, 409)).code, "JOB_PACKAGE_INACTIVE");
    await button(applicant, "Pay with Razorpay").click();
    await applicant.getByRole("dialog", { name: "Simulated Razorpay Checkout" }).waitFor();
    const upstreamId = await applicant.evaluate(() => window.qaCheckout.order_id);
    assert.equal(gateway.orders.get(upstreamId).amount, 200_000);
    await button(applicant, "Close checkout").click();
    const failed = gateway.authorize(upstreamId);
    failed.status = "failed";
    await gateway.webhook(origin, "jobs-failed", "payment.failed", { payment: { entity: failed } });
    await button(applicant, "Check payment status").click();
    await applicant.getByText("Razorpay reported a failed payment. You can try again.", { exact: true }).waitFor();
    await button(applicant, "Pay with Razorpay").click();
    await applicant.getByRole("dialog", { name: "Simulated Razorpay Checkout" }).waitFor();
    assert.equal(await applicant.evaluate(() => window.qaCheckout.order_id), upstreamId);
    const payment = gateway.authorize(upstreamId);
    await applicant.evaluate((value) => { window.qaConfirmation = value; }, gateway.checkoutConfirmation(payment));
    await button(applicant, "Return payment confirmation").click();
    await applicant.getByText("Waiting for Razorpay to confirm payment.", { exact: true }).waitFor();
    assert.equal((await call("get", orderPath, undefined, 200)).canApply, false);
    const paid = gateway.capture(payment);
    await gateway.webhook(origin, "jobs-captured", "order.paid", { payment: { entity: payment }, order: { entity: paid } });
    await button(applicant, "Check payment status").click();
    await link(applicant, "Start an application").click();
    await applicant.getByLabel("Company", { exact: true }).fill(request.company);
    await applicant.getByLabel("Role", { exact: true }).fill(request.role);
    await applicant.getByRole("combobox", { name: /^Saved resume/ }).selectOption(resume.id);
    await applicant.getByText("Preview selected resume", { exact: true }).waitFor();
    await checkAccessibility(applicant, "Job application and resume consent");
    await call("post", `${catalog}/requests`, { ...request, consent: "unknown" }, 400);
    assert.equal((await call("post", `${catalog}/requests`, { ...request, resumeId: otherResume.id }, 404)).code, "RESUME_NOT_FOUND");
    assert.equal((await call("post", `${catalog}/requests`, { ...request, resumeRevision: 7 }, 409)).code, "RESUME_CHANGED");
    await applicant.getByRole("checkbox", { name: /^I authorize/ }).check();
    await button(applicant, "Submit application").click();
    await applicant.getByText("Resume sharing authorized for this application.", { exact: true }).waitFor();
    const { applications: [submitted] } = await call("get", mine, undefined, 200);
    assert.deepEqual(submitted.history.map(({ status }) => status), ["submitted"]);
    assert.equal(submitted.resumeSnapshot, undefined);
    const applicantPath = `${mine}/${submitted.id}`;
    const staffDetail = `${adminPath}/requests/${submitted.id}`;
    await otherCall("get", applicantPath, undefined, 404);
    await otherCall("post", `${applicantPath}/withdraw`, {}, 404);
    await otherCall("get", `${staffDetail}/resume/pdf`, undefined, 403);
    await adminCall("get", `/resumes/${resume.id}`, undefined, 404);
    assert.equal((await call("post", `${catalog}/requests`, { ...request, company: "cedar   labs", role: "Different role" }, 409)).code,
      "DUPLICATE_JOB_APPLICATION");
    assert.equal((await call("get", orderPath, undefined, 200)).remaining, 9);

    const edited = await call("patch", `/resumes/${resume.id}`, {
      revision: resume.revision, title: "Later private edit", template: resume.template, sections: resume.sections,
    }, 200);
    const [snapshot] = await sql`SELECT resume_snapshot, resume_revision FROM job_applications WHERE _id = ${submitted.id}`;
    assert.equal(snapshot.resumeSnapshot.title, "Original research resume");
    assert.equal(snapshot.resumeRevision, resume.revision);
    await admin.goto(`${origin}${adminPath}`);
    await link(admin, "Cedar Labs · Research assistant").click();
    const downloading = admin.waitForEvent("download");
    await button(admin, "Download consented resume").click();
    assert.equal((await downloading).suggestedFilename(), "submitted-resume.pdf");
    assert.equal((await adminCall("patch", staffDetail, { status: "accepted" }, 409)).code, "INVALID_JOB_STATUS");
    await admin.getByRole("combobox", { name: /^Next status/ }).selectOption("reviewing");
    await admin.getByLabel("Note visible to the applicant").fill("The research team is reviewing your request.");
    await button(admin, "Save status").click();
    await admin.getByText("Application status updated.", { exact: true }).waitFor();
    await adminCall("patch", staffDetail, { status: "sent" }, 200);
    await adminCall("patch", staffDetail, { status: "accepted" }, 200);
    await applicant.reload();
    await applicant.getByText("The research team is reviewing your request.", { exact: true }).waitFor();
    await button(applicant, "Revoke resume sharing").click();
    await button(applicant, "Confirm revocation").click();
    await applicant.getByText("Resume sharing has ended.", { exact: true }).waitFor();
    await adminCall("get", `${staffDetail}/resume/pdf`, undefined, 404);
    assert.equal((await call("get", applicantPath, undefined, 200)).status, "accepted");
    assert.equal((await call("get", orderPath, undefined, 200)).remaining, 9);

    const createRequest = (company, orderId = order.id) => ({ ...request, company, orderId, resumeRevision: edited.revision });
    const withdraw = await call("post", `${catalog}/requests`, createRequest("Willow Systems"), 201);
    assert.equal((await call("post", `${mine}/${withdraw.id}/withdraw`, {}, 200)).status, "withdrawn");
    assert.equal((await call("get", orderPath, undefined, 200)).remaining, 9);
    const rejected = await call("post", `${catalog}/requests`, createRequest("Maple Systems"), 201);
    const rejectedStaff = `${adminPath}/requests/${rejected.id}`;
    await adminCall("patch", rejectedStaff, { status: "rejected" }, 200);
    await adminCall("get", `${rejectedStaff}/resume/pdf`, undefined, 404);
    assert.equal((await call("get", orderPath, undefined, 200)).remaining, 9);

    await admin.goto(`${origin}${adminPath}`);
    await button(admin, `Archive ${mainTitle}`).click();
    await admin.getByText("Package archived.", { exact: true }).waitFor();
    await call("get", `${catalog}/${main.id}`, undefined, 404);
    let refundApplication;
    for (let i = 1; i <= 8; i++) {
      refundApplication = await call("post", `${catalog}/requests`, createRequest(`Company ${i}`), 201);
    }
    const race = await Promise.all(["First final company", "Second final company"].map((company) =>
      call("post", `${catalog}/requests`, createRequest(company), [201, 409])));
    assert.equal(race.filter(({ status }) => status === "submitted").length, 1);
    assert.equal(race.filter(({ code }) => code === "JOB_PACKAGE_EXHAUSTED").length, 1);
    assert.equal((await call("get", orderPath, undefined, 200)).remaining, 0);

    for (const [option, fee] of Object.entries({ "20-companies": 240_000, "50-companies": 250_000, unlimited: 320_000 })) {
      const offer = await adminCall("post", `${adminPath}/packages`, {
        title: option, description: "QA package", option, ...(option === "unlimited" && { validityDays: 45 }),
      }, 201);
      const path = `${adminPath}/packages/${offer.id}`;
      await adminCall("patch", path, { status: "published" }, 200);
      assert.equal((await call("get", `${catalog}/${offer.id}`, undefined, 200)).pricePaise, fee);
      const ordered = await call("post", "/job-package-orders", { packageId: offer.id }, 200);
      const variantPath = `/job-package-orders/${ordered.id}`;
      const upstream = await call("post", `${variantPath}/payment`, {}, 200);
      assert.equal(upstream.amountPaise, fee);
      if (option === "50-companies") {
        await adminCall("patch", path, { status: "archived" }, 200);
        assert.equal((await call("post", `${variantPath}/payment`, {}, 409)).code, "JOB_PACKAGE_UNAVAILABLE");
      }
      if (option !== "unlimited") continue;
      gateway.capture(gateway.authorize(upstream.orderId));
      const unlimited = await call("post", `${variantPath}/payment/reconcile`, {}, 200);
      assert.equal(unlimited.remaining, null);
      assert.equal(Date.parse(unlimited.expiresAt) - Date.parse(unlimited.receipt.paidAt), 45 * 86_400_000);
      await call("post", `${catalog}/requests`, createRequest("Unlimited company", ordered.id), 201);
      await sql`UPDATE orders SET paid_at = now() - interval '46 days' WHERE _id = ${ordered.id}`;
      assert.equal((await call("post", `${catalog}/requests`, createRequest("Expired company", ordered.id), 409)).code, "JOB_PACKAGE_INACTIVE");
    }

    payment.status = "refunded";
    payment.amount_refunded = payment.amount;
    await gateway.webhook(origin, "jobs-refunded", "refund.processed", {
      payment: { entity: payment },
      refund: { entity: { id: "rfnd_jobs", payment_id: payment.id, amount: payment.amount, currency: "INR", status: "processed" } },
    });
    assert.equal((await call("get", orderPath, undefined, 200)).status, "refunded");
    assert.equal((await call("get", `${mine}/${refundApplication.id}`, undefined, 200)).status, "withdrawn");
    await adminCall("get", `${adminPath}/requests/${refundApplication.id}/resume/pdf`, undefined, 404);
    assert.equal((await call("post", `${catalog}/requests`, createRequest("Refunded package company"), 409)).code, "JOB_PACKAGE_INACTIVE");
  } finally {
    await browser.close();
  }
});
