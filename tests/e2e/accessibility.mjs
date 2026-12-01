import assert from "node:assert/strict";
import axe from "axe-core";

export async function checkAccessibility(page, screen) {
  if ((page.viewportSize()?.width ?? Infinity) <= 400) {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      `${screen} fits the mobile viewport without horizontal scrolling`);
  }
  if (!(await page.evaluate(() => Boolean(window.axe)))) {
    await page.addScriptTag({ content: axe.source });
  }
  const { violations } = await page.evaluate(() => window.axe.run({
    runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"],
  }));
  assert.deepEqual(violations.map(({ id, nodes }) => ({
    id, elements: nodes.map(({ target, failureSummary }) => ({ target, failureSummary })),
  })), [], screen);
}
