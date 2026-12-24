import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.route("**/grid/tendencies.json", (route) => route.fulfill({ status: 404 }));
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("/");
  await expect(page.locator(".tendencies-source")).toContainText("Sample data, not GRID");
});

test("editing pool priorities and adding a plan keeps the desk in view", async ({ page }) => {
  const priority = page.locator('input.prio[data-role="Mid"]');
  await priority.evaluate((input) => input.scrollIntoView({ block: "center" }));
  await priority.fill("Taliyah, Ahri");
  const beforePriority = await page.evaluate(() => window.scrollY);
  expect(beforePriority).toBeGreaterThan(100);
  await priority.press("Tab");
  expect(Math.abs(await page.evaluate(() => window.scrollY) - beforePriority)).toBeLessThanOrEqual(2);
  await expect(priority).toHaveValue("Taliyah, Ahri");
  await expect(page.locator('input.prio[data-role="Bot"]')).toBeFocused();
  await expect(page.locator(".health tr", { hasText: "Mid" }).locator(".num")).toHaveText("2/2");

  await page.locator("#pchamp").fill("Ahri");
  await page.locator("#pgame").selectOption("2");
  const beforePlan = await page.evaluate(() => window.scrollY);
  expect(beforePlan).toBeGreaterThan(100);
  await page.locator("#planform button").click();
  expect(Math.abs(await page.evaluate(() => window.scrollY) - beforePlan)).toBeLessThanOrEqual(2);
  await expect(page.locator(".plan")).toContainText("G2 · C9 · Ahri");
});

test("keeps search focused while drafting, skipping and undoing", async ({ page }) => {
  const search = page.locator("#q");
  await expect(search).toBeFocused();
  await search.fill("Azir");
  await expect(search).toBeFocused();
  await search.press("Enter");
  await expect(page.locator(".slot.ban").first()).toContainText("Azir");
  await expect(search).toBeFocused();

  // Exercise the drafting action without moving focus from search.
  await page.locator("#skip").evaluate((button: HTMLButtonElement) => button.click());
  await expect(page.locator('.slot.ban[data-step="1"]')).toContainText("no ban");
  await expect(search).toBeFocused();
  await page.keyboard.press("Control+z");
  await expect(page.locator('.slot.ban[data-step="1"]')).not.toContainText("no ban");
  await expect(search).toBeFocused();

  await page.locator("#skip").click();
  await expect(search).toBeFocused();
  await page.locator("#undo").click();
  await expect(search).toBeFocused();
  await page.locator('[data-champ="Rell"]').click();
  await expect(page.locator('.slot.ban[data-step="1"]')).toContainText("Rell");
  await expect(search).toBeFocused();
  await page.locator("#undo").click();
  await expect(search).toBeFocused();

  await page.locator("#skip").focus();
  await page.keyboard.press("Space");
  await expect(page.locator('.slot.ban[data-step="1"]')).toContainText("no ban");
  await expect(page.locator("#skip")).toBeFocused();
  await page.locator("#undo").focus();
  await page.keyboard.press("Space");
  await expect(page.locator('.slot.ban[data-step="1"]')).not.toContainText("no ban");
  await expect(page.locator("#undo")).toBeFocused();
  await search.focus();
  for (let i = 0; i < 5; i++) await page.locator("#skip").evaluate((button: HTMLButtonElement) => button.click());
  await search.fill("Ahri");
  await search.press("Enter");
  await expect(page.locator('.slot.pick[data-step="6"]')).toContainText("Ahri");
  await expect(search).toBeFocused();
  await page.keyboard.press("Control+z");
  await expect(page.locator('.slot.pick[data-step="6"]')).not.toContainText("Ahri");
  await expect(search).toBeFocused();
});

test("clicking into the plan after editing a priority keeps focus there", async ({ page }) => {
  const priority = page.locator('input.prio[data-role="Mid"]');
  await priority.fill("Ahri");
  await page.locator("#pchamp").click();
  await expect(page.locator("#pchamp")).toBeFocused();
  await expect(page.locator(".health tr", { hasText: "Mid" }).locator(".num")).toHaveText("1/1");
});

test("preserves other controls on undo and refocuses search without scrolling", async ({ page }) => {
  const search = page.locator("#q");
  await search.fill("Azir");
  await search.press("Enter");

  const priority = page.locator('input.prio[data-role="Mid"]');
  await priority.evaluate((input) => input.scrollIntoView({ block: "center" }));
  await priority.fill("Ahri, Taliyah");
  const beforeUndo = await page.evaluate(() => window.scrollY);
  expect(beforeUndo).toBeGreaterThan(100);
  await page.keyboard.press("Control+z");
  expect(Math.abs(await page.evaluate(() => window.scrollY) - beforeUndo)).toBeLessThanOrEqual(2);
  await expect(priority).toBeFocused();
  await expect(priority).toHaveValue("Ahri, Taliyah");
  await expect(page.locator(".slot.ban").first()).not.toContainText("Azir");

  const team = page.locator("#tendencies-team");
  await team.focus();
  await team.selectOption("sample-rivals");
  await page.keyboard.press("Control+z");
  await expect(team).toBeFocused();
  await expect(team).toHaveValue("sample-rivals");

  const planChampion = page.locator("#pchamp");
  await planChampion.fill("Ahri");
  await page.keyboard.press("Control+z");
  await expect(planChampion).toBeFocused();
  await expect(planChampion).toHaveValue("Ahri");

  const length = page.locator("#bo");
  await length.focus();
  await length.selectOption("3");
  await expect(length).toBeFocused();
  await page.keyboard.press("Control+z");
  await expect(length).toBeFocused();

  const teamName = page.locator("#t0");
  await teamName.fill("Cloud Nine");
  await page.keyboard.press("Control+z");
  await expect(teamName).toBeFocused();
  await expect(teamName).toHaveValue("Cloud Nine");
  await teamName.press("Tab");
  await expect(page.locator("#t1")).toBeFocused();

  const undo = page.locator("#undo");
  await undo.focus();
  await page.keyboard.press("Control+z");
  await expect(undo).toBeFocused();

  await priority.evaluate((input) => input.scrollIntoView({ block: "center" }));
  await search.evaluate((input: HTMLInputElement) => input.focus({ preventScroll: true }));
  const beforeSearchUndo = await page.evaluate(() => window.scrollY);
  expect(beforeSearchUndo).toBeGreaterThan(100);
  await page.keyboard.press("Control+z");
  expect(Math.abs(await page.evaluate(() => window.scrollY) - beforeSearchUndo)).toBeLessThanOrEqual(2);
  await expect(search).toBeFocused();
});