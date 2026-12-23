import { expect, test } from "@playwright/test";
import { SAMPLE_TENDENCIES } from "../src/tendencies";

test("shows the sample when GRID data is missing and lets coaches select a team", async ({ page }) => {
  await page.route("**/grid/tendencies.json", (route) => route.fulfill({ status: 404 }));
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("/");
  const panel = page.locator(".tendencies");
  await expect(panel).toContainText("Sample data, not GRID");
  await expect(panel).toContainText("npm run grid");
  await expect(panel.locator("#tendencies-team")).toHaveValue("sample-c9");
  await expect(panel).toContainText("first rotation");
  await expect(panel).toContainText("3/3 games");
  await panel.locator("#tendencies-team").selectOption("sample-rivals");
  await expect(panel.locator(".tendencies-team-name")).toHaveText("Sample Rivals");
});

test("loads valid local aggregates and falls back on malformed data", async ({ page }) => {
  await page.route("**/grid/tendencies.json", (route) => route.fulfill({ json: SAMPLE_TENDENCIES }));
  await page.goto("/");
  const panel = page.locator(".tendencies");
  await expect(panel.locator(".tendencies-source")).toHaveText("GRID data");
  await expect(panel.locator("#tendencies-team option", { hasText: "Cloud9 Kia" })).toHaveCount(1);
  await page.unrouteAll();
  await page.route("**/grid/tendencies.json", (route) => route.fulfill({ json: { teams: [{}] } }));
  await page.reload();
  await expect(panel).toContainText("Sample data, not GRID");
});