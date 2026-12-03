import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { checkAccessibility } from "./accessibility.mjs";
import { setup } from "./phase-one-fixture.mjs";

const password = "Synthetic job directory QA password";
const catalog = "/job-information";
const mine = "/me/job-information";
const adminPath = "/admin/job-information";
const adminApi = `${adminPath}/listings`;
const button = (page, name) => page.getByRole("button", { name, exact: true });
const link = (page, name) => page.getByRole("link", { name, exact: true });

test("Job Information publishes, searches, filters, and privately saves vacancies on PostgreSQL", { timeout: 120_000 }, async (t) => {
  const { origin, sql, staffAccount, verificationLink } = await setup(t);
  const api = `${origin}/api/v1`;
  const browser = await chromium.launch({ executablePath: process.env.TIG_E2E_BROWSER_EXECUTABLE });
  try {
    const admin = await browser.newPage();
    const member = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const visitor = await browser.newPage();
    for (const page of [admin, member, visitor]) page.setDefaultTimeout(10_000);
    async function login(page, email) {
      await page.goto(`${origin}/login`);
      await page.getByLabel("Email address").fill(email);
      await page.getByLabel("Password", { exact: true }).fill(password);
      await button(page, "Sign in").click();
    }
    async function caller(page) {
      const csrf = await page.request.get(`${api}/auth/csrf`);
      const headers = { Origin: origin, "X-CSRF-Token": (await csrf.json()).data.token };
      return async (method, url, data, expected) => {
        const result = await page.request[method](`${api}${url}`, { headers, data });
        const body = result.status() === 204 ? undefined : await result.json();
        assert.equal(result.status(), expected, JSON.stringify(body));
        return body?.data ?? body?.error;
      };
    }
    const adminEmail = "job-information-admin@example.test";
    const totp = await staffAccount(adminEmail, password);
    await login(admin, adminEmail);
    await admin.getByLabel("Authenticator code").fill(totp.generate());
    await button(admin, "Verify and sign in").click();
    await link(admin, "Administration").click();
    await link(admin, "Manage Job Information").click();
    const adminCall = await caller(admin);
    const publicCall = await caller(visitor);

    const memberEmail = "job-information-member@example.test";
    await member.goto(`${origin}/register`);
    await member.getByLabel("Email address").fill(memberEmail);
    await button(member, "Send verification link").click();
    await member.goto(await verificationLink(memberEmail));
    await member.getByLabel("Name", { exact: true }).fill("Vacancy Reader");
    await member.getByLabel("Password", { exact: true }).fill(password);
    await button(member, "Verify and create account").click();
    await member.getByText("Your account is ready. You can sign in now.").waitFor();
    await login(member, memberEmail);
    await member.getByRole("heading", { name: "Membership exam", exact: true }).waitFor();
    const memberCall = await caller(member);
    await memberCall("get", adminApi, undefined, 403);

    const deadline = new Date(Date.now() + 7 * 86_400_000);
    const details = {
      title: "Data Analyst", organization: "Public Research Board", sector: "government", employmentType: "contract",
      location: "Bengaluru, Karnataka", description: "Maintain public research dashboards.", eligibility: "A degree in statistics is required.",
      deadline: deadline.toISOString(), sourceUrl: "https://recruitment.example.test/notices/data-analyst",
    };
    for (const sourceUrl of ["javascript:alert(1)", "https://user:password@example.test/", "data:text/plain,notice"]) {
      await adminCall("post", adminApi, { ...details, sourceUrl }, 400);
    }
    await link(admin, "Create listing").click();
    await admin.getByLabel("Job title").fill(details.title);
    await admin.getByLabel("Organization").fill(details.organization);
    await admin.getByRole("combobox", { name: /^Sector/ }).selectOption(details.sector);
    await admin.getByRole("combobox", { name: /^Employment type/ }).selectOption(details.employmentType);
    await admin.getByLabel("Location").fill(details.location);
    await admin.getByLabel("Application deadline (your local time)").fill(
      new Date(deadline.getTime() - deadline.getTimezoneOffset() * 60_000).toISOString().slice(0, 16),
    );
    await admin.getByLabel("Source URL").fill(details.sourceUrl);
    await admin.getByLabel("Description").fill(details.description);
    await admin.getByLabel("Eligibility criteria").fill(details.eligibility);
    await button(admin, "Create draft listing").click();
    await button(admin, "Publish listing").waitFor();
    const id = new URL(admin.url()).pathname.split("/").at(-1);
    const listingApi = `${adminApi}/${id}`;
    const detailPath = `${catalog}/${id}`;
    await publicCall("get", detailPath, undefined, 404);
    assert.deepEqual((await publicCall("get", catalog, undefined, 200)).listings, []);
    await button(admin, "Publish listing").click();
    await admin.getByText("Listing published.", { exact: true }).waitFor();
    const initial = await publicCall("get", detailPath, undefined, 200);
    assert.deepEqual([initial.status, initial.availability], ["published", "open"]);
    const eligibility = "A degree in statistics or mathematics is required.";
    await admin.getByLabel("Eligibility criteria").fill(eligibility);
    await button(admin, "Save listing changes").click();
    await admin.getByText("Listing changes saved.", { exact: true }).waitFor();
    assert.equal((await publicCall("get", detailPath, undefined, 200)).eligibility, eligibility);
    assert.equal((await adminCall("put", listingApi, { ...details, revision: initial.revision }, 409)).code, "JOB_VACANCY_CHANGED");
    assert.equal((await adminCall("patch", listingApi, { status: "archived", revision: initial.revision }, 409)).code, "JOB_VACANCY_CHANGED");

    async function publish(input) {
      const listing = await adminCall("post", adminApi, input, 201);
      return adminCall("patch", `${adminApi}/${listing.id}`, { status: "published", revision: listing.revision }, 200);
    }
    const privateListing = await publish({
      ...details, title: "Private Data Analyst", organization: "Example Analytics", sector: "private", employmentType: "full-time",
    });
    const archivedDraft = await adminCall("post", adminApi, { ...details, title: "Unpublished statistics analyst" }, 201);
    const expiredDraft = await adminCall("post", adminApi, {
      ...details, title: "Expired draft", deadline: new Date(Date.now() - 86_400_000).toISOString(),
    }, 201);
    assert.equal((await adminCall("patch", `${adminApi}/${expiredDraft.id}`, {
      status: "published", revision: expiredDraft.revision,
    }, 409)).code, "JOB_DEADLINE_PASSED");
    await publicCall("get", `${catalog}/${archivedDraft.id}`, undefined, 404);
    const closing = await publish({ ...details, title: "Library Assistant", location: "New Delhi", employmentType: "part-time" });
    await sql`UPDATE job_vacancies SET deadline = now() - interval '1 minute' WHERE _id = ${closing.id}`;
    assert.equal((await publicCall("get", `${catalog}/${closing.id}`, undefined, 200)).availability, "closed");
    assert.deepEqual((await publicCall("get", `${catalog}?availability=closed`, undefined, 200)).listings.map(({ id }) => id), [closing.id]);
    assert.deepEqual((await publicCall("get", `${catalog}?q=library`, undefined, 200)).listings, []);
    assert.deepEqual((await publicCall("get", `${catalog}?q=PUBLIC%20anal%20MATH&location=bengaluru&sector=government&employmentType=contract`,
      undefined, 200)).listings.map(({ id }) => id), [id]);
    assert.deepEqual((await publicCall("get", `${catalog}?q=%25`, undefined, 200)).listings, []);
    await publicCall("get", `${catalog}?sector=unknown`, undefined, 400);
    assert.equal((await publicCall("get", `${catalog}?cursor=badcursor`, undefined, 400)).code, "INVALID_JOB_CURSOR");

    await member.goto(`${origin}${catalog}`);
    await link(member, privateListing.title).waitFor();
    assert.ok(await member.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await checkAccessibility(member, "Job Information search");
    await member.getByRole("searchbox", { name: "Search vacancies" }).fill("public anal");
    await member.getByRole("combobox", { name: /^Sector/ }).selectOption("government");
    await member.getByRole("combobox", { name: /^Employment type/ }).selectOption("contract");
    await member.getByLabel("Location", { exact: true }).fill("Bengaluru");
    await button(member, "Search jobs").click();
    await member.waitForURL((url) => url.searchParams.get("sector") === "government");
    await link(member, details.title).click();
    await member.getByText(eligibility, { exact: true }).waitFor();
    assert.equal(await link(member, "Open source notice (new tab)").getAttribute("href"), details.sourceUrl);
    await button(member, "Save listing").click();
    await member.getByText("Listing saved.", { exact: true }).waitFor();
    await link(member, "View saved listings").click();
    await link(member, details.title).waitFor();
    await publicCall("get", mine, undefined, 401);
    await publicCall("post", `${catalog}/requests`, { listingId: id }, 401);
    await adminCall("get", `${mine}/${id}`, undefined, 404);
    await adminCall("delete", `${mine}/${id}`, {}, 204);
    const [first, duplicated] = await Promise.all([
      memberCall("post", `${catalog}/requests`, { listingId: id }, 201),
      memberCall("post", `${catalog}/requests`, { listingId: id }, 201),
    ]);
    assert.equal(first.savedAt, duplicated.savedAt);
    assert.equal((await memberCall("get", mine, undefined, 200)).listings.length, 1);

    const [{ _id: actor }] = await sql`SELECT _id FROM users WHERE email = ${adminEmail}`;
    await sql`INSERT INTO job_vacancies (_id, title, organization, sector, employment_type, location, description, eligibility,
        deadline, source_url, status, updated_by)
      SELECT lpad(to_hex(i), 24, '0'), 'Pagination vacancy ' || i, 'Example', 'private', 'temporary', 'Remote',
        'Synthetic listing', 'QA only', ${deadline.toISOString()}::timestamptz, 'https://jobs.example.test/notice', 'published', ${actor}
      FROM generate_series(1, 26) AS ids(i)`;
    const firstPage = await publicCall("get", `${catalog}?q=Pagination`, undefined, 200);
    const secondPage = await publicCall("get", `${catalog}?q=Pagination&cursor=${firstPage.nextCursor}`, undefined, 200);
    const seen = [...firstPage.listings, ...secondPage.listings].map(({ id: key }) => key);
    assert.deepEqual([firstPage.listings.length, secondPage.listings.length, new Set(seen).size], [24, 2, 26]);
    assert.deepEqual(seen, [...seen].sort());
    assert.equal(secondPage.nextCursor, undefined);
    await visitor.goto(`${origin}${catalog}?q=Pagination`);
    await button(visitor, "Load more listings").click();
    await link(visitor, "Pagination vacancy 26").waitFor();

    await button(admin, "Archive listing").click();
    await admin.getByText("Listing archived.", { exact: true }).waitFor();
    await publicCall("get", detailPath, undefined, 404);
    await memberCall("post", `${catalog}/requests`, { listingId: id }, 404);
    const archived = await adminCall("get", listingApi, undefined, 200);
    await adminCall("put", listingApi, { ...details, title: "Private archive revision", revision: archived.revision }, 200);
    const saved = await memberCall("get", `${mine}/${id}`, undefined, 200);
    assert.deepEqual([saved.title, saved.availability], [details.title, "unavailable"]);
    await member.reload();
    await member.getByText("Public Research Board · Unavailable", { exact: true }).waitFor();
    await button(member, "Remove Data Analyst from saved listings").click();
    await member.getByText("You have no saved listings.", { exact: true }).waitFor();
    await memberCall("get", `${mine}/${id}`, undefined, 404);
    await admin.goto(`${origin}${adminPath}?status=archived`);
    await link(admin, "Private archive revision").waitFor();
    await memberCall("post", `${catalog}/requests`, { listingId: closing.id }, 201);
    assert.equal((await memberCall("get", `${mine}/${closing.id}`, undefined, 200)).availability, "closed");
  } finally {
    await browser.close();
  }
});
