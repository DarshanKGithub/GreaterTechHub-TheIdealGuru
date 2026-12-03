import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { checkAccessibility } from "./accessibility.mjs";
import { setup } from "./phase-one-fixture.mjs";
import { interceptCheckout } from "./razorpay-simulator.mjs";

const password = "Synthetic internship QA password";
const catalog = "/internships";
const mine = "/me/internships";
const adminPath = "/admin/internships";
const button = (page, name) => page.getByRole("button", { name, exact: true });
const link = (page, name) => page.getByRole("link", { name, exact: true });

test("Internships verify listings, settle duration-based fees, and track assignments and completion", { timeout: 120_000 }, async (t) => {
  const { origin, sql, gateway, staffAccount, verificationLink } = await setup(t);
  const api = `${origin}/api/v1`;
  const browser = await chromium.launch({ executablePath: process.env.TIG_E2E_BROWSER_EXECUTABLE });
  try {
    const admin = await browser.newPage();
    const student = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const other = await browser.newPage();
    await interceptCheckout(student);
    for (const page of [admin, student, other]) page.setDefaultTimeout(10_000);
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
      await page.getByText("Your account is ready. You can sign in now.").waitFor();
      await login(page, email);
      await page.getByRole("heading", { name: "Membership exam", exact: true }).waitFor();
    }
    async function caller(page) {
      const csrf = await page.request.get(`${api}/auth/csrf`);
      const headers = { Origin: origin, "X-CSRF-Token": (await csrf.json()).data.token };
      return async (method, url, data, status) => {
        const response = await page.request[method](`${api}${url}`, { headers, data });
        const body = await response.json();
        assert.equal(response.status(), status, JSON.stringify(body));
        return body.data ?? body.error;
      };
    }
    const adminEmail = "internships-admin@example.test";
    const totp = await staffAccount(adminEmail, password);
    await login(admin, adminEmail);
    await admin.getByLabel("Authenticator code").fill(totp.generate());
    await button(admin, "Verify and sign in").click();
    await link(admin, "Administration").click();
    await link(admin, "Manage internships").click();
    await register(student, "internships-student@example.test", "Internship Student");
    await register(other, "internships-other@example.test", "Other Student");
    const adminCall = await caller(admin);
    const studentCall = await caller(student);
    const otherCall = await caller(other);
    await studentCall("get", `${adminPath}/listings`, undefined, 403);

    const deadline = new Date(Date.now() + 7 * 86_400_000);
    const title = "Institute research internship";
    const organization = "Example Research Institute";
    const description = "Work with the research team on source analysis.";
    const eligibility = "Applicants must be able to write a short research summary.";
    await admin.getByLabel("Internship title").fill(title);
    await admin.getByLabel("Host organization").fill(organization);
    await admin.getByRole("combobox", { name: /^Internship option/ }).selectOption("institute-45-days");
    await admin.getByLabel("Deadline (your local time)").fill(
      new Date(deadline.getTime() - deadline.getTimezoneOffset() * 60_000).toISOString().slice(0, 16),
    );
    await admin.getByLabel("Description").fill(description);
    await admin.getByLabel("Eligibility criteria").fill(eligibility);
    await button(admin, "Create draft listing").click();
    await admin.getByText("Draft listing created.", { exact: true }).waitFor();
    const [listing] = await adminCall("get", `${adminPath}/listings`, undefined, 200);
    const listingAdmin = `${adminPath}/listings/${listing.id}`;
    const listingPublic = `${catalog}/${listing.id}`;
    assert.equal((await adminCall("patch", listingAdmin, { status: "published" }, 409)).code, "INTERNSHIP_PUBLICATION_UNAVAILABLE");
    await studentCall("get", listingPublic, undefined, 404);
    await link(admin, title).click();
    await button(admin, "Mark host and listing verified").click();
    await admin.getByText("Listing verified.", { exact: true }).waitFor();
    await button(admin, "Publish listing").click();
    await admin.getByText("Listing published.", { exact: true }).waitFor();
    assert.equal((await studentCall("get", listingPublic, undefined, 200)).pricePaise, 400_000);

    await student.goto(`${origin}${catalog}`);
    await student.getByRole("combobox", { name: /^Host type/ }).selectOption("company");
    await student.getByText("No published listings match this selection.", { exact: true }).waitFor();
    await student.getByRole("combobox", { name: /^Host type/ }).selectOption("institute");
    await link(student, title).click();
    await student.getByText(eligibility, { exact: true }).waitFor();
    await checkAccessibility(student, "Internship application");
    const input = { listingId: listing.id, statement: "I have experience writing research summaries.", confirmsEligibility: true };
    await studentCall("post", `${catalog}/requests`, { ...input, confirmsEligibility: false }, 400);
    await student.getByLabel("Application statement").fill(input.statement);
    await student.getByRole("checkbox", { name: "I meet the listed eligibility criteria" }).check();
    await button(student, "Submit application").click();
    await student.getByText("Awaiting review", { exact: true }).waitFor();
    const [application] = await studentCall("get", mine, undefined, 200);
    assert.equal(application.statement, undefined);
    assert.equal((await studentCall("post", `${catalog}/requests`, input, 201)).id, application.id);
    const rejected = await otherCall("post", `${catalog}/requests`, input, 201);
    await adminCall("patch", `${adminPath}/applications/${rejected.id}`, { status: "rejected" }, 200);
    await otherCall("post", "/internship-orders", { applicationId: rejected.id }, 409);
    const applicant = `${mine}/${application.id}`;
    const staffApplication = `${adminPath}/applications/${application.id}`;
    await otherCall("get", applicant, undefined, 404);
    await otherCall("post", `${applicant}/withdraw`, {}, 404);
    await studentCall("post", "/internship-orders", { applicationId: application.id }, 409);
    await admin.reload();
    await link(admin, "Internship Student").click();
    await button(admin, "Approve application").click();
    await admin.getByText("Application approved.", { exact: true }).waitFor();
    await student.reload();
    await button(student, "Continue to payment").click();
    await button(student, "Pay with Razorpay").click();
    await student.getByRole("dialog", { name: "Simulated Razorpay Checkout" }).waitFor();
    const providerOrderId = await student.evaluate(() => window.qaCheckout.order_id);
    assert.equal(gateway.orders.get(providerOrderId).amount, 400_000);
    const [ownOrder] = await sql`SELECT _id FROM orders WHERE internship_application_id = ${application.id}`;
    const orderPath = `/internship-orders/${ownOrder._id}`;
    await otherCall("get", orderPath, undefined, 404);
    await button(student, "Close checkout").click();
    const failure = gateway.authorize(providerOrderId);
    failure.status = "failed";
    await gateway.webhook(origin, "internship-failed", "payment.failed", { payment: { entity: failure } });
    await button(student, "Check payment status").click();
    await student.getByText("Razorpay reported a failed payment. You can try again.", { exact: true }).waitFor();
    await button(student, "Pay with Razorpay").click();
    await student.getByRole("dialog", { name: "Simulated Razorpay Checkout" }).waitFor();
    assert.equal(await student.evaluate(() => window.qaCheckout.order_id), providerOrderId);
    const payment = gateway.authorize(providerOrderId);
    await student.evaluate((confirmation) => { window.qaConfirmation = confirmation; }, gateway.checkoutConfirmation(payment));
    await button(student, "Return payment confirmation").click();
    await student.getByText("Waiting for Razorpay to confirm payment.", { exact: true }).waitFor();
    assert.equal((await studentCall("get", applicant, undefined, 200)).status, "approved");
    const paid = gateway.capture(payment);
    await gateway.webhook(origin, "internship-captured", "order.paid", { payment: { entity: payment }, order: { entity: paid } });
    await button(student, "Check payment status").click();
    await student.getByText("₹4,000 · Paid · Test mode", { exact: true }).waitFor();
    await link(student, "View internship application").click();
    await student.getByText("Staff will assign your placement.", { exact: true }).waitFor();
    await admin.reload();
    const starts = new Date(Date.now() - 60 * 86_400_000);
    const startsOn = starts.toISOString().slice(0, 10);
    const endsOn = new Date(starts.getTime() + 44 * 86_400_000).toISOString().slice(0, 10);
    await admin.getByLabel("Placement start date").fill(startsOn);
    await admin.getByLabel("Mentor").fill("Research Mentor");
    await admin.getByLabel("Private placement instructions").fill("Check in with the research team.");
    await button(admin, "Assign placement").click();
    await admin.getByText("Placement assigned.", { exact: true }).waitFor();
    assert.equal((await studentCall("get", applicant, undefined, 200)).placement.endsOn, endsOn);
    await otherCall("get", `${applicant}/progress`, undefined, 404);
    await studentCall("put", `${staffApplication}/attendance`, { day: startsOn, status: "present" }, 403);
    assert.equal((await adminCall("put", `${staffApplication}/attendance`, {
      day: deadline.toISOString().slice(0, 10), status: "present",
    }, 400)).code, "INVALID_ATTENDANCE_DATE");
    assert.equal((await adminCall("post", `${staffApplication}/complete`, {}, 409)).code, "INTERNSHIP_COMPLETION_UNAVAILABLE");
    await admin.getByLabel("Attendance date").fill(startsOn);
    await button(admin, "Save attendance").click();
    await admin.getByText("Attendance saved.", { exact: true }).waitFor();
    await admin.getByLabel("Assignment title").fill("Research summary");
    await admin.getByLabel("Assignment instructions").fill("Summarize the sources in one paragraph.");
    await button(admin, "Add assignment").click();
    await admin.getByText("Assignment added.", { exact: true }).waitFor();
    assert.equal((await adminCall("post", `${staffApplication}/complete`, {}, 409)).code, "INTERNSHIP_COMPLETION_UNAVAILABLE");
    await student.reload();
    await student.getByText(`${startsOn} · present`, { exact: true }).waitFor();
    await student.getByLabel("Submission for Research summary").fill("I reviewed and summarized three research sources.");
    await button(student, "Submit assignment").click();
    await student.getByText("Assignment submitted.", { exact: true }).waitFor();
    await admin.reload();
    await button(admin, "Accept submission").click();
    await admin.getByText("Assignment accepted.", { exact: true }).waitFor();
    await button(admin, "Mark internship complete").click();
    await admin.getByText("Internship marked complete.", { exact: true }).waitFor();
    await student.reload();
    await student.getByText("Completed", { exact: true }).waitFor();
    await student.getByText("Accepted by staff", { exact: true }).waitFor();
    const [accepted] = (await studentCall("get", `${applicant}/progress`, undefined, 200)).assignments;
    await studentCall("put", `${applicant}/assignments/${accepted.id}`, { submission: "Changing an accepted assignment" }, 409);

    for (const [option, fee] of Object.entries({
      "institute-60-days": 600_000, "company-45-days": 650_000, "company-60-days": 800_000, "company-6-months": 1_500_000,
    })) {
      const variant = await adminCall("post", `${adminPath}/listings`, {
        title: option, organization, description, eligibility, option, deadline: deadline.toISOString(),
      }, 201);
      const variantPath = `${adminPath}/listings/${variant.id}`;
      await adminCall("post", `${variantPath}/verify`, {}, 200);
      await adminCall("patch", variantPath, { status: "published" }, 200);
      const apply = await otherCall("post", `${catalog}/requests`, { ...input, listingId: variant.id }, 201);
      await adminCall("patch", `${adminPath}/applications/${apply.id}`, { status: "approved" }, 200);
      const order = await otherCall("post", "/internship-orders", { applicationId: apply.id }, 200);
      assert.equal((await otherCall("post", "/internship-orders", { applicationId: apply.id }, 200)).id, order.id);
      const variantOrder = `/internship-orders/${order.id}`;
      const upstream = await otherCall("post", `${variantOrder}/payment`, {}, 200);
      assert.equal(upstream.amountPaise, fee);
      if (option === "company-6-months") {
        gateway.capture(gateway.authorize(upstream.orderId));
        await otherCall("post", `${variantOrder}/payment/reconcile`, {}, 200);
        const placementAdmin = `${adminPath}/applications/${apply.id}`;
        const placed = await adminCall("post", `${placementAdmin}/placement`, {
          startsOn: "2032-08-31", mentor: "Company mentor", instructions: "Join the project kickoff.",
        }, 200);
        assert.equal(placed.placement.endsOn, "2033-02-27");
        const withdrawn = await otherCall("post", `${mine}/${apply.id}/withdraw`, {}, 200);
        assert.equal(withdrawn.placement, undefined);
        assert.equal((await otherCall("get", variantOrder, undefined, 200)).status, "refund_pending");
        await otherCall("get", `${mine}/${apply.id}/progress`, undefined, 409);
      }
      if (option !== "company-45-days") continue;
      await adminCall("patch", variantPath, { status: "archived" }, 200);
      assert.equal((await otherCall("post", `${variantOrder}/payment`, {}, 409)).code, "INTERNSHIP_PAYMENT_UNAVAILABLE");
      assert.equal((await otherCall("post", `${mine}/${apply.id}/withdraw`, {}, 200)).status, "withdrawn");
      const late = gateway.authorize(upstream.orderId);
      gateway.capture(late);
      const review = await otherCall("post", `${variantOrder}/payment/reconcile`, {}, 200);
      assert.deepEqual([review.status, review.application.status], ["refund_pending", "withdrawn"]);
      assert.ok((await adminCall("get", "/finance/payment-review", undefined, 200)).some((item) => item.id === order.id));
      late.status = "refunded";
      late.amount_refunded = late.amount;
      await gateway.webhook(origin, "internship-refund", "refund.processed", {
        payment: { entity: late },
        refund: { entity: { id: "rfnd_internship", payment_id: late.id, amount: late.amount, currency: "INR", status: "processed" } },
      });
      assert.equal((await otherCall("get", variantOrder, undefined, 200)).application.status, "refunded");
    }
    await sql`UPDATE internship_listings SET deadline = now() - interval '1 minute' WHERE _id = ${listing.id}`;
    assert.equal((await adminCall("post", `${catalog}/requests`, input, 409)).code, "INTERNSHIP_APPLICATIONS_CLOSED");
    await admin.goto(`${origin}${adminPath}/${listing.id}`);
    await button(admin, "Archive listing").click();
    await admin.getByText("Listing archived.", { exact: true }).waitFor();
    await studentCall("get", listingPublic, undefined, 404);
    assert.equal((await studentCall("get", applicant, undefined, 200)).status, "completed");
  } finally {
    await browser.close();
  }
});
