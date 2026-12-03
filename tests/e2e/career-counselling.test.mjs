import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { checkAccessibility } from "./accessibility.mjs";
import { setup } from "./phase-one-fixture.mjs";
import { interceptCheckout } from "./razorpay-simulator.mjs";

const password = "Synthetic counselling QA password";
const path = "/career-counselling";
const management = `/admin${path}`;
const button = (page, name) => page.getByRole("button", { name, exact: true });
const link = (page, name) => page.getByRole("link", { name, exact: true });

test("Career Counselling verifies staff, reserves group seats, and settles appointments and refunds", { timeout: 120_000 }, async (t) => {
  const { origin, sql, gateway, staffAccount, verificationLink } = await setup(t);
  const api = `${origin}/api/v1`;
  const browser = await chromium.launch({ executablePath: process.env.TIG_E2E_BROWSER_EXECUTABLE });
  try {
    const admin = await browser.newPage();
    const customer = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const second = await browser.newPage();
    await interceptCheckout(customer);
    for (const page of [admin, customer, second]) page.setDefaultTimeout(10_000);

    async function signin(page, email) {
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
      await signin(page, email);
      await page.getByRole("heading", { name: "Membership exam", exact: true }).waitFor();
    }
    async function caller(page) {
      const csrf = await page.request.get(`${api}/auth/csrf`);
      const headers = { Origin: origin, "X-CSRF-Token": (await csrf.json()).data.token };
      return async (method, url, data, status) => {
        const response = await page.request[method](`${api}${url}`, { headers, data });
        const body = await response.json();
        assert.ok([status].flat().includes(response.status()), JSON.stringify(body));
        return body.data ?? body.error;
      };
    }
    const adminEmail = "counselling-admin@example.test";
    const totp = await staffAccount(adminEmail, password);
    await signin(admin, adminEmail);
    await admin.getByLabel("Authenticator code").fill(totp.generate());
    await button(admin, "Verify and sign in").click();
    await link(admin, "Administration").click();
    await link(admin, "Manage Career Counselling").click();
    const adminCall = await caller(admin);
    await register(customer, "counselling-customer@example.test", "Counselling Customer");
    await register(second, "counselling-second@example.test", "Second Customer");
    const customerCall = await caller(customer);
    const secondCall = await caller(second);
    await customerCall("get", `${management}/counsellors`, undefined, 403);
    await admin.getByLabel("Counsellor name").fill("Alex Example");
    await admin.getByLabel("Public credentials summary").fill("Career guidance diploma and counselling experience.");
    await button(admin, "Add counsellor").click();
    await admin.getByText("Counsellor added.", { exact: true }).waitFor();
    const [counsellor] = await adminCall("get", `${management}/counsellors`, undefined, 200);
    await admin.getByRole("combobox", { name: /^Counsellor/ }).selectOption(counsellor.id);
    await admin.getByRole("combobox", { name: /^Counselling option/ }).selectOption("career-group");
    await admin.getByLabel("Offering title").fill("Choosing a career");
    await admin.getByLabel("Description").fill("Explore careers in a small group.");
    await button(admin, "Create draft offering").click();
    await admin.getByText("Draft offering created.", { exact: true }).waitFor();
    const [offering] = await adminCall("get", `${management}/offerings`, undefined, 200);
    const offeringApi = `${management}/offerings/${offering.id}`;
    assert.equal((await adminCall("patch", offeringApi, { status: "published" }, 409)).code, "COUNSELLOR_UNVERIFIED");
    await customerCall("get", `${path}/${offering.id}`, undefined, 404);
    await button(admin, "Mark credentials verified").click();
    await admin.getByText("Counsellor verified.", { exact: true }).waitFor();
    await link(admin, "Choosing a career").click();
    await button(admin, "Publish offering").click();
    await admin.getByText("Offering published.", { exact: true }).waitFor();

    const starts = new Date(Date.now() + 3 * 86_400_000);
    starts.setMinutes(0, 0, 0);
    function localInput(date) {
      return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
    }
    const ends = new Date(starts.getTime() + 1_800_000);
    const details = "Join using the private meeting code QA-564.";
    await admin.getByLabel("Start time (your local time)").fill(localInput(starts));
    await admin.getByLabel("End time (your local time)").fill(localInput(ends));
    await admin.getByLabel("Group capacity").fill("2");
    await admin.getByLabel("Private appointment instructions").fill(details);
    await button(admin, "Add appointment slot").click();
    await admin.getByText("Appointment slot added.", { exact: true }).waitFor();
    const [slot] = await customerCall("get", `/providers/${counsellor.id}/slots`, undefined, 200);
    assert.equal(slot.available, 2);
    assert.equal(slot.appointmentDetails, undefined);
    assert.equal((await adminCall("post", `${offeringApi}/slots`, {
      startsAt: starts.toISOString(), endsAt: ends.toISOString(), capacity: 2, appointmentDetails: details,
    }, 409)).code, "SLOT_UNAVAILABLE");

    await customer.goto(`${origin}${path}`);
    await link(customer, "Choosing a career").click();
    await customer.getByText("2 of 2 seats available", { exact: true }).waitFor();
    await checkAccessibility(customer, "Career Counselling appointment selection");
    await customer.getByRole("button", { name: /^Reserve / }).click();
    await customer.getByRole("heading", { name: "Counselling appointment", exact: true }).waitFor();
    const input = { offeringId: offering.id, slotId: slot.id };
    const [booking] = await customerCall("get", `/me${path}`, undefined, 200);
    assert.equal((await customerCall("post", `${path}/requests`, input, 201)).id, booking.id);
    assert.equal(booking.status, "held");
    assert.equal(booking.appointmentDetails, undefined);
    const competitors = [secondCall, adminCall];
    const race = await Promise.all(competitors.map((call) => call("post", "/bookings", input, [201, 409])));
    assert.equal(race.filter((entry) => entry.status === "held").length, 1);
    assert.equal(race.filter((entry) => entry.code === "SLOT_FULL").length, 1);
    const winner = race.findIndex((entry) => entry.status === "held");
    await secondCall("get", `/booking-orders/${booking.orderId}`, undefined, 404);
    await secondCall("post", `/bookings/${booking.id}/cancel`, {}, 404);
    const cancelled = await competitors[winner]("post", `/bookings/${race[winner].id}/cancel`, {}, 200);
    assert.equal(cancelled.status, "cancelled");
    assert.equal((await competitors[winner]("post", `/booking-orders/${cancelled.orderId}/payment`, {}, 409)).code, "BOOKING_UNAVAILABLE");

    const orderPath = `/booking-orders/${booking.orderId}`;
    await button(customer, "Pay with Razorpay").click();
    await customer.getByRole("dialog", { name: "Simulated Razorpay Checkout" }).waitFor();
    const gatewayOrderId = await customer.evaluate(() => window.qaCheckout.order_id);
    assert.equal(gateway.orders.get(gatewayOrderId).amount, 100_000);
    await button(customer, "Close checkout").click();
    const failure = gateway.authorize(gatewayOrderId);
    failure.status = "failed";
    await gateway.webhook(origin, "counselling-failed", "payment.failed", { payment: { entity: failure } });
    await button(customer, "Check payment status").click();
    await customer.getByText("Razorpay reported a failed payment. You can try again.", { exact: true }).waitFor();
    await button(customer, "Pay with Razorpay").click();
    await customer.getByRole("dialog", { name: "Simulated Razorpay Checkout" }).waitFor();
    assert.equal(await customer.evaluate(() => window.qaCheckout.order_id), gatewayOrderId);
    const payment = gateway.authorize(gatewayOrderId);
    await customer.evaluate((confirmation) => { window.qaConfirmation = confirmation; }, gateway.checkoutConfirmation(payment));
    await button(customer, "Return payment confirmation").click();
    await customer.getByText("Waiting for Razorpay to confirm payment.", { exact: true }).waitFor();
    assert.equal((await customerCall("get", orderPath, undefined, 200)).booking.status, "held");
    const paid = gateway.capture(payment);
    await gateway.webhook(origin, "counselling-captured", "order.paid", { payment: { entity: payment }, order: { entity: paid } });
    await button(customer, "Check payment status").click();
    await customer.getByText(details, { exact: true }).waitFor();
    await link(customer, "My appointments").click();
    await customer.getByText(details, { exact: true }).waitFor();
    await link(customer, "View appointment and payment").click();
    await button(customer, "Cancel appointment").click();
    await button(customer, "Confirm cancellation").click();
    await customer.getByText("Appointment cancelled.", { exact: true }).waitFor();
    const [review] = await adminCall("get", "/finance/payment-review", undefined, 200);
    assert.deepEqual([review.id, review.status], [booking.orderId, "refund_pending"]);
    payment.status = "refunded";
    payment.amount_refunded = payment.amount;
    await gateway.webhook(origin, "counselling-refund", "refund.processed", {
      payment: { entity: payment },
      refund: { entity: { id: "rfnd_counselling", payment_id: payment.id, amount: payment.amount, currency: "INR", status: "processed" } },
    });
    assert.equal((await customerCall("get", orderPath, undefined, 200)).status, "refunded");

    for (const [index, [option, amount]] of Object.entries({
      "career-personal": 200_000, "parents-group": 100_000, "parents-personal": 200_000, "face-to-face": 400_000,
    }).entries()) {
      const variant = await adminCall("post", `${management}/offerings`, {
        counsellorId: counsellor.id, option, title: option, description: "QA appointment",
      }, 201);
      const variantPath = `${management}/offerings/${variant.id}`;
      const window = {
        startsAt: new Date(starts.getTime() + (index + 1) * 3_600_000).toISOString(),
        endsAt: new Date(ends.getTime() + (index + 1) * 3_600_000).toISOString(), appointmentDetails: details,
      };
      if (option === "career-personal") {
        assert.equal((await adminCall("post", `${variantPath}/slots`, { ...window, capacity: 2 }, 400)).code, "INVALID_CAPACITY");
      }
      const timeSlot = await adminCall("post", `${variantPath}/slots`, { ...window, capacity: 1 }, 201);
      await adminCall("patch", variantPath, { status: "published" }, 200);
      const variantInput = { offeringId: variant.id, slotId: timeSlot.id };
      const held = await secondCall("post", `${path}/requests`, variantInput, 201);
      const paymentPath = `/booking-orders/${held.orderId}/payment`;
      const upstream = await secondCall("post", paymentPath, {}, 200);
      assert.equal(upstream.amountPaise, amount);
      if (option !== "career-personal") continue;
      await sql`UPDATE bookings SET expires_at = now() - interval '1 second' WHERE _id = ${held.id}`;
      assert.equal((await secondCall("post", paymentPath, {}, 409)).code, "BOOKING_UNAVAILABLE");
      const replacement = await customerCall("post", "/bookings", variantInput, 201);
      const latePayment = gateway.authorize(upstream.orderId);
      gateway.capture(latePayment);
      const expired = await secondCall("post", `${paymentPath}/reconcile`, {}, 200);
      assert.deepEqual([expired.booking.status, expired.status], ["expired", "refund_pending"]);
      const newOrder = `/booking-orders/${replacement.orderId}/payment`;
      const newUpstream = await customerCall("post", newOrder, {}, 200);
      gateway.capture(gateway.authorize(newUpstream.orderId));
      assert.equal((await customerCall("post", `${newOrder}/reconcile`, {}, 200)).booking.status, "confirmed");
      await sql`UPDATE counselling_slots SET starts_at = now() - interval '1 hour', ends_at = now() - interval '30 minutes' WHERE _id = ${timeSlot.id}`;
      await admin.goto(`${origin}${management}/${variant.id}`);
      await admin.getByText("Counselling Customer · counselling-customer@example.test", { exact: true }).waitFor();
      await button(admin, "Mark appointment complete").click();
      await admin.getByText("Appointment completed.", { exact: true }).waitFor();
      assert.equal((await customerCall("get", `/booking-orders/${replacement.orderId}`, undefined, 200)).booking.status, "completed");
    }
    await admin.goto(`${origin}${management}/${offering.id}`);
    await button(admin, "Archive offering").click();
    await admin.getByText("Offering archived.", { exact: true }).waitFor();
    await customerCall("get", `${path}/${offering.id}`, undefined, 404);
    assert.equal((await customerCall("post", `${path}/requests`, input, 409)).code, "SLOT_UNAVAILABLE");
    assert.equal((await customerCall("get", orderPath, undefined, 200)).booking.status, "cancelled");
  } finally {
    await browser.close();
  }
});
