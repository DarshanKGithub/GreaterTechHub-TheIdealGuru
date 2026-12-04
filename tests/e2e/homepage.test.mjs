import assert from "node:assert/strict";
import { join } from "node:path";
import test from "node:test";
import { chromium } from "playwright";
import { checkAccessibility } from "./accessibility.mjs";
import { fillLoginDetails, setup } from "./phase-one-fixture.mjs";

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

    for (const width of [390, 768, 1040, 1440]) {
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
      const homeServices = main.getByRole("region", { name: "Explore our services" });
      const servicePaths = await homeServices.getByRole("link").evaluateAll((items) => items.map((item) => item.getAttribute("href")).sort());
      assert.equal(new Set(servicePaths).size, 25);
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
      const services = button(nav, "Services");
      await services.focus();
      await page.keyboard.press("Enter");
      const servicePanel = nav.locator("#public-links-services");
      await link(servicePanel, "iPhone Store").waitFor();
      assert.equal(await services.getAttribute("aria-expanded"), "true");
      assert.deepEqual(await servicePanel.getByRole("link").evaluateAll((items) => items.map((item) => item.getAttribute("href")).sort()), servicePaths);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `Services menu fits ${width}px`);
      await page.keyboard.press("Tab");
      assert.equal(await link(servicePanel, "All services").evaluate((item) => document.activeElement === item), true);
      await checkAccessibility(page, `Open Services menu at ${width}px`);
      if (width === 1440) {
        const destinations = new Set(servicePaths.map((path) => `${origin}${path}`));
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
      await page.goto(`${origin}/services`);
      const directory = page.getByRole("main");
      await directory.getByRole("heading", { name: "Services", exact: true }).waitFor();
      const directoryLinks = await directory.getByRole("link").evaluateAll((items) => items.map((item) => item.getAttribute("href")).sort());
      assert.deepEqual(directoryLinks, servicePaths.filter((path) => path !== "/services").concat("/services/my").sort());
      await page.close();
    }
  } finally {
    await browser.close();
  }
});

test("Super Admin publishes a homepage event and invites a teacher who can activate their account", { timeout: 120_000 }, async (t) => {
  const { origin, staffAccount, teacherInvitationLink } = await setup(t);
  const browser = await chromium.launch({ executablePath: process.env.TIG_E2E_BROWSER_EXECUTABLE });
  try {
    const admin = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
    const publicPage = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
    const teacher = await browser.newPage({ reducedMotion: "reduce" });
    for (const page of [admin, publicPage, teacher]) page.setDefaultTimeout(10000);
    const adminEmail = "events-admin@example.test";
    const adminPassword = "An example super admin password";
    const authenticator = await staffAccount(adminEmail, adminPassword);
    await admin.goto(`${origin}/login`);
    await fillLoginDetails(admin, adminEmail, adminPassword);
    await button(admin, "Sign in").click();
    await admin.getByLabel("Authenticator code").fill(authenticator.generate());
    await button(admin, "Verify and sign in").click();
    await admin.waitForURL("**/dashboard");
    await admin.goto(`${origin}/admin/super-admin`);
    const navigation = admin.getByRole("navigation", { name: "Super Admin navigation" });
    await link(navigation, "Homepage events").click();
    await admin.getByLabel("Event title").fill("Career Planning Workshop");
    await admin.getByLabel("Event date").fill("2099-08-15");
    await admin.getByLabel("Venue or online format").fill("Online webinar");
    await admin.getByLabel("Event description").fill("Explore study and career choices in a guided workshop.");
    await button(admin, "Create draft").click();
    await admin.getByText("Event draft created.").waitFor();

    await publicPage.goto(origin);
    const events = publicPage.getByRole("region", { name: "Upcoming events" });
    await events.getByText("No upcoming events are scheduled.").waitFor();
    await button(admin, "Publish event").click();
    await button(admin, "Confirm publish").click();
    await admin.getByText("Event published.").waitFor();
    await publicPage.reload();
    await events.getByRole("heading", { name: "Career Planning Workshop" }).waitFor();
    await events.getByText("Online webinar").waitFor();
    assert.equal(await events.locator("time").getAttribute("datetime"), "2099-08-15");
    await checkAccessibility(publicPage, "Mobile homepage with a published event");

    await link(navigation, "Teacher accounts").click();
    const teacherEmail = "invited-teacher@example.test";
    const teacherName = "Example Teacher";
    const teacherPassword = "A separate example teacher password";
    await admin.getByLabel("Teacher name").fill(teacherName);
    await admin.getByLabel("Teacher email address").fill(teacherEmail);
    await button(admin, "Send teacher invitation").click();
    await admin.getByText(`Teacher invitation sent to ${teacherEmail}.`, { exact: true }).waitFor();

    await teacher.goto(await teacherInvitationLink(teacherEmail));
    await teacher.getByLabel("Mobile number").fill("9876543210");
    await teacher.getByLabel("Date of birth").fill("1990-05-12");
    await teacher.getByLabel("Password", { exact: true }).fill(teacherPassword);
    await button(teacher, "Activate teacher account").click();
    await teacher.getByText("Your account is ready. You can sign in now.").waitFor();
    await teacher.goto(`${origin}/login`);
    await teacher.getByLabel("Name", { exact: true }).fill(teacherName);
    await teacher.getByLabel("Mobile number").fill("9876543210");
    await teacher.getByLabel("Email address").fill(teacherEmail);
    await teacher.getByLabel("Date of birth").fill("1990-05-12");
    await teacher.getByLabel("Password", { exact: true }).fill(teacherPassword);
    await button(teacher, "Sign in").click();
    await teacher.waitForURL("**/teacher");
  } finally {
    await browser.close();
  }
});
