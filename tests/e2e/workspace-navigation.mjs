import assert from "node:assert/strict";
import { join } from "node:path";
import { checkAccessibility } from "./accessibility.mjs";

export async function checkWorkspaceNavigation(page, role, current) {
  const menu = page.getByRole("button", { name: `${role} menu`, exact: true });
  const navigation = page.getByRole("navigation", { name: `${role} navigation`, exact: true });
  const dialog = page.getByRole("dialog", { name: `${role} menu`, exact: true });

  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= width, `${role} fits ${width}px`);
    await checkAccessibility(page, `${role} dashboard at ${width}px`);
    if (process.env.TIG_E2E_SCREENSHOT_DIR) {
      await page.screenshot({ path: join(process.env.TIG_E2E_SCREENSHOT_DIR, `tig-${role.toLowerCase()}-${width}.png`) });
    }
    if (width <= 900) {
      assert.equal(await navigation.count(), 0);
      await menu.focus();
      await page.keyboard.press("Enter");
      await dialog.waitFor();
      assert.equal(await dialog.evaluate((element) => element.contains(document.activeElement)), true);
      await page.keyboard.press("Tab");
      assert.equal(await dialog.evaluate((element) => element.contains(document.activeElement)), true);
    } else {
      assert.equal(await menu.count(), 0);
    }
    const selected = navigation.getByRole("link", { name: current, exact: true });
    await selected.waitFor();
    assert.equal(await selected.getAttribute("aria-current"), "page");
    if (width <= 900) {
      await checkAccessibility(page, `${role} drawer at ${width}px`);
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
      assert.equal(await menu.evaluate((element) => element === document.activeElement), true);
    }
  }
}
