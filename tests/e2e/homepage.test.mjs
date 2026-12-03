import assert from "node:assert/strict";
import { join } from "node:path";
import test from "node:test";
import { chromium } from "playwright";
import { checkAccessibility } from "./accessibility.mjs";
import { setup } from "./phase-one-fixture.mjs";

const link = (element, name) => element.getByRole("link", { name, exact: true });
const button = (element, name) => element.getByRole("button", { name, exact: true });

test("homepage shows published programs and supports accessible navigation on mobile, tablet, and desktop", { timeout: 120_000 }, async (t) => {
  const { origin, sql, legacyCourseDraft } = await setup(t);
  const browser = await chromium.launch({ executablePath: process.env.TIG_E2E_BROWSER_EXECUTABLE });
  try {
    const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce", isMobile: true, hasTouch: true });
    await mobile.goto(origin);
    await mobile.getByText(/New listings will appear here when published/).waitFor();
    await mobile.route("**/api/v1/learning/catalog", (route) => route.fulfill({ status: 503, json: {} }));
    await mobile.reload();
    await mobile.getByText(/Some listings couldn’t load/).waitFor();
    await link(mobile.getByRole("main"), "Browse English courses").waitFor();
    await mobile.close();

    const publishedId = await legacyCourseDraft("Practical English Workshop", 50000, ["Practice a conversation."]);
    await legacyCourseDraft("Private course draft", 50000, ["Draft lesson."]);
    await sql`UPDATE learning_courses SET status = 'published' WHERE _id = ${publishedId}`;

    for (const width of [390, 768, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
      page.setDefaultTimeout(8000);
      await page.addInitScript(() => {
        window.homeLayoutShift = 0;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            if (!entry.hadRecentInput) window.homeLayoutShift += entry.value;
          }
        }).observe({ type: "layout-shift", buffered: true });
      });
      await page.goto(origin);
      const banner = page.getByRole("banner");
      const nav = banner.getByRole("navigation", { name: "Main navigation" });
      const toggle = button(banner, "Open navigation menu");
      const main = page.getByRole("main");
      assert.equal(await link(banner, "The Ideal Guru").getAttribute("href"), "/");
      assert.equal(await link(banner, "Sign in").getAttribute("href"), "/login");
      assert.equal(await link(banner, "Create an account").getAttribute("href"), "/register");
      assert.equal(await link(banner, "Create an account").isVisible(), true);
      assert.equal(await link(banner, "Sign in").isVisible(), true);
      await link(main, "Practical English Workshop").waitFor();
      assert.equal(await link(main, "Practical English Workshop").getAttribute("href"), `/learning/english-language/${publishedId}`);
      assert.equal(await main.getByText("Private course draft").count(), 0);
      await main.getByText("₹500", { exact: true }).waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `Homepage fits ${width}px`);
      assert.ok(await page.evaluate(() => window.homeLayoutShift < 0.05), `Homepage layout is stable at ${width}px`);
      await checkAccessibility(page, `Homepage at ${width}px`);
      if (process.env.TIG_E2E_SCREENSHOT_DIR) {
        await page.screenshot({ path: join(process.env.TIG_E2E_SCREENSHOT_DIR, `tig-home-${width}.png`) });
      }

      await link(main, "Explore programs").click();
      await page.waitForURL("**/#pathways");
      await page.evaluate(() => window.scrollTo(0, 0));
      if (width < 1031) {
        await toggle.focus();
        await page.keyboard.press("Enter");
        assert.equal(await button(banner, "Close navigation menu").getAttribute("aria-expanded"), "true");
      } else {
        assert.equal(await toggle.isVisible(), false);
      }
      const learn = button(nav, "Learn");
      await learn.focus();
      await page.keyboard.press("Enter");
      assert.equal(await learn.getAttribute("aria-expanded"), "true");
      await page.keyboard.press("Tab");
      assert.equal(await link(nav, "All courses").evaluate((item) => document.activeElement === item), true);
      await page.keyboard.press("Escape");
      assert.equal(await learn.getAttribute("aria-expanded"), "false");
      assert.equal(await learn.evaluate((item) => document.activeElement === item), true);

      for (const [category, target] of [["Careers", "Internships"], ["Student Services", "Study abroad"]]) {
        await button(nav, category).click();
        await link(nav, target).waitFor();
      }
      await checkAccessibility(page, `Open navigation at ${width}px`);
      if (width === 1440) {
        const destinations = new Set();
        for (const category of ["Learn", "Careers", "Student Services"]) {
          const trigger = button(nav, category);
          if (await trigger.getAttribute("aria-expanded") === "false") await trigger.click();
          const links = await nav.getByRole("link").evaluateAll((items) => items.map((item) => item.href));
          for (const href of links) destinations.add(href);
        }
        for (const href of destinations) assert.equal((await page.request.get(href)).status(), 200, href);
      }
      if (width < 1031) {
        await page.keyboard.press("Escape");
        await page.keyboard.press("Escape");
        assert.equal(await toggle.evaluate((item) => document.activeElement === item), true);
        await toggle.click();
      }
      await link(nav, "Membership").click();
      await page.waitForURL("**/#membership");
      await page.getByRole("heading", { name: "How student membership works" }).waitFor();

      await link(main, "Browse Talent Hunt").click();
      await page.waitForURL("**/learning?subject=talent-hunt");
      assert.equal(await page.getByLabel("Subject area").inputValue(), "talent-hunt");
      await page.goto(origin);
      await link(banner, "Sign in").click();
      await page.getByRole("heading", { name: "Sign in", exact: true }).waitFor();
      await page.goto(origin);
      await link(banner, "Create an account").click();
      await page.getByRole("heading", { name: "Create your account", exact: true }).waitFor();
      await page.close();
    }
  } finally {
    await browser.close();
  }
});
