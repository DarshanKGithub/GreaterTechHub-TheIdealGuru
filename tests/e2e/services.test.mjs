import test from "node:test";
import { chromium } from "playwright";
import { checkAccessibility } from "./accessibility.mjs";
import { fillLoginDetails, fillRegistrationDetails, setup } from "./phase-one-fixture.mjs";
import { interceptCheckout } from "./razorpay-simulator.mjs";

const button = (page, name) => page.getByRole("button", { name, exact: true });
const link = (page, name) => page.getByRole("link", { name, exact: true });

test("customers buy event tickets and prepare an iPhone order from the cart", { timeout: 120_000 }, async (t) => {
  const { origin, staffAccount, verificationLink, gateway } = await setup(t);
  const browser = await chromium.launch({ executablePath: process.env.TIG_E2E_BROWSER_EXECUTABLE });
  try {
    const admin = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
    const member = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, reducedMotion: "reduce" });
    for (const page of [admin, member]) page.setDefaultTimeout(10_000);
    await interceptCheckout(member);
    const password = "Synthetic password for service checkout";
    const adminEmail = "service-operator@example.test";
    const authenticator = await staffAccount(adminEmail, password);
    await admin.goto(`${origin}/login`);
    await fillLoginDetails(admin, adminEmail, password);
    await button(admin, "Sign in").click();
    await admin.getByLabel("Authenticator code").fill(authenticator.generate());
    await button(admin, "Verify and sign in").click();
    await admin.waitForURL("**/dashboard");
    await admin.goto(`${origin}/admin/super-admin/services`);
    await admin.getByLabel("Listing title").fill("Career workshop tickets");
    await admin.getByLabel("Description").fill("An example workshop.");
    await admin.getByLabel("Ticket price (₹)").fill("500");
    await admin.getByLabel("Venue or online format").fill("Fixture hall");
    await admin.getByLabel("Starts at (local time)").fill("2099-09-10T10:00");
    await admin.getByLabel("Capacity").fill("2");
    await button(admin, "Create listing draft").click();
    await button(admin, "Publish listing").click();
    await button(admin, "Archive listing").waitFor();
    await checkAccessibility(admin, "Service management");

    await admin.getByLabel("Service", { exact: true }).selectOption("product-selling");
    await admin.getByRole("heading", { name: "New iPhone Store listing" }).waitFor();
    await admin.getByLabel("Listing title").fill("iPhone test model");
    await admin.getByLabel("Description").fill("Synthetic store listing.");
    await admin.getByLabel("Price (₹)", { exact: true }).fill("80000");
    await admin.getByLabel("Stock quantity").fill("2");
    await admin.getByLabel("SKU").fill("QA-IPHONE");
    await button(admin, "Create listing draft").click();
    await button(admin, "Publish listing").click();
    await button(admin, "Archive listing").waitFor();

    const email = "service-customer@example.test";
    await member.goto(`${origin}/register`);
    await fillRegistrationDetails(member, email, "Service Customer", password);
    await button(member, "Send verification link").click();
    await member.goto(await verificationLink(email));
    await member.getByLabel("Password", { exact: true }).fill(password);
    await button(member, "Verify and create account").click();
    await member.getByText("Your account is ready. You can sign in now.").waitFor();
    await member.goto(`${origin}/login`);
    await fillLoginDetails(member, email, password);
    await button(member, "Sign in").click();
    await member.waitForURL("**/membership/exam");

    await member.goto(origin);
    await link(member, "Browse event tickets").click();
    await link(member, "Career workshop tickets").click();
    await member.getByText("₹500.00 ticket + ₹200.00 service charge per person").waitFor();
    await button(member, "Continue").click();
    await button(member, "Review checkout").click();
    await member.getByText("₹700.00", { exact: true }).waitFor();
    await button(member, "Pay with Razorpay").click();
    await member.getByRole("dialog", { name: "Simulated Razorpay Checkout" }).waitFor();
    const gatewayOrderId = await member.evaluate(() => window.qaCheckout.order_id);
    const payment = gateway.authorize(gatewayOrderId);
    await member.evaluate((proof) => { window.qaConfirmation = proof; }, gateway.checkoutConfirmation(payment));
    await button(member, "Return payment confirmation").click();
    await member.getByText("Waiting for Razorpay to confirm payment.").waitFor();
    gateway.capture(payment);
    await gateway.webhook(origin, "qa-service-ticket-captured", "payment.captured", { payment: { entity: payment } });
    await member.getByText(payment.id, { exact: false }).waitFor();
    await link(member, "My service requests").click();
    const qr = member.getByRole("img", { name: "Event ticket QR code" });
    await qr.waitFor();
    await member.waitForFunction(() => [...document.images].some((image) => image.alt === "Event ticket QR code" && image.naturalWidth > 0));
    await checkAccessibility(member, "Mobile service requests with a paid ticket");

    await member.goto(`${origin}/services/product-selling`);
    await link(member, "iPhone test model").click();
    await button(member, "Add to cart").click();
    await member.getByText("Added to your cart.").waitFor();
    await link(member, "View cart").click();
    await member.getByLabel("Shipping address").fill("10 Example Street, Delhi");
    await button(member, "Continue to order review").click();
    await member.waitForURL("**/services/my");
    await member.getByRole("heading", { name: "iPhone test model", exact: true }).waitFor();
    await member.getByText("iPhone Store · Quote available", { exact: true }).waitFor();
  } finally {
    await browser.close();
  }
});
