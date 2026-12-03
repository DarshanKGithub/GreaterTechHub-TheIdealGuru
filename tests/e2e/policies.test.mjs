import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { checkAccessibility } from "./accessibility.mjs";
import { setup } from "./phase-one-fixture.mjs";

test("approved policy previews are reachable from the footer and readable without signing in", { timeout: 120_000 }, async (t) => {
  const { origin } = await setup(t);
  const browser = await chromium.launch({ executablePath: process.env.TIG_E2E_BROWSER_EXECUTABLE });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
    page.setDefaultTimeout(10_000);
    const footer = page.getByRole("navigation", { name: "Footer links", exact: true });
    const main = page.getByRole("main");
    await page.goto(origin);

    for (const [label, slug, title, section, copy] of [
      ["Privacy", "privacy", "Privacy policy", "Who can see your information", "Resumes are private by default."],
      ["Refunds", "refunds", "Refund policy", "Membership and learning", "Request a full refund within seven calendar days of payment if you have yet to save a resume"],
      ["Cancellations", "cancellations", "Cancellation policy", "Cancellation fees and refunds", "We charge no separate cancellation fee."],
      ["Support", "support", "Support", "Support and complaints contact", "We aim to acknowledge complaints within 48 hours"],
    ]) {
      const url = `${origin}/policies/${slug}`;
      await footer.getByRole("link", { name: label, exact: true }).click();
      await page.waitForURL(url);
      assert.equal((await page.reload()).status(), 200);
      await main.getByRole("heading", { name: title, level: 1, exact: true }).waitFor();
      await main.getByRole("heading", { name: section, level: 2, exact: true }).waitFor();
      await main.getByText("Approved preview.", { exact: false }).waitFor();
      await main.getByText(copy, { exact: false }).waitFor();
      assert.match(await page.locator('meta[name="robots"]').getAttribute("content"), /\bnoindex\b/);
      await checkAccessibility(page, title);
    }

    assert.equal(await main.getByRole("link", { name: "Sign in", exact: true }).getAttribute("href"), "/login");
    assert.equal(await main.getByRole("link", { name: "Reset your password", exact: true }).getAttribute("href"), "/forgot-password");
    await main.getByRole("link", { name: "Refund policy", exact: true }).click();
    await main.getByRole("link", { name: "Cancellation policy", exact: true }).click();
    await main.getByRole("link", { name: "Support", exact: true }).click();
    await page.waitForURL(`${origin}/policies/support`);
    assert.equal((await page.request.get(`${origin}/policies/unknown`)).status(), 404);
  } finally {
    await browser.close();
  }
});
