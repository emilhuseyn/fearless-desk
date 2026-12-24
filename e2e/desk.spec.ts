// A coach drafts game 1 by keyboard, marks the winner, opens game 2 and sees Fearless locks and pool health.
import { expect, test } from "@playwright/test";

declare global {
  interface Window { __desk: { state: { series: { games: { choices: (string | null)[] }[] } }; pick(id: string): void } }
}

const G1 = ["Azir", "Rell", "Nautilus", "Kalista", "Yone", "Corki", // bans
  "Rumble", "Viego", "Taliyah", "Ezreal", "Alistar", "Ksante",      // picks B1 R1 R2 B2 B3 R3
  "Vi", "Renata", "Poppy", "Orianna",                               // bans phase 2
  "Varus", "Sejuani", "Ahri", "Braum"];                             // picks R4 B4 B5 R5

test("draft by keyboard, then Fearless locks in game 2", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  // Committed screenshots must never show licensed GRID aggregates: serve the labelled sample instead.
  await page.route("**/grid/tendencies.json", (route) => route.fulfill({ status: 404 }));
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.locator("h1")).toHaveText("FEARLESS DESK");
  // Mid priorities for C9 before the series.
  await page.locator('input.prio[data-role="Mid"]').fill("Taliyah, Ahri, Orianna, Syndra");
  await page.locator('input.prio[data-role="Mid"]').press("Tab");
  // First six steps by typing + Enter, like a coach would during the draft.
  for (const name of G1.slice(0, 6)) {
    await page.locator("#q").fill(name);
    await page.locator("#q").press("Enter");
  }
  await expect(page.locator(".slot.ban").first()).toContainText("Azir");
  // The rest through the same pick function the grid buttons call.
  for (const name of G1.slice(6)) {
    const id = await page.evaluate((n) => [...document.querySelectorAll<HTMLElement>("[data-champ]")].find((b) => b.querySelector(".cn")?.textContent === n)?.dataset.champ ?? n, name);
    await page.evaluate((i) => window.__desk.pick(i), id);
  }
  await expect(page.locator(".banner")).toContainText("Draft complete");
  await page.screenshot({ path: "e2e/shots/game1-complete.png" });
  await page.locator('[data-win="C9"]').click();
  page.once("dialog", (d) => d.accept());
  await page.locator("#next").click();
  await expect(page.locator(".tab.on")).toContainText("G2");
  // Taliyah and Ahri were picked in game 1: locked for both teams, and C9 Mid pool shows 2 of 4 open.
  const tal = page.locator('[data-champ="Taliyah"]');
  await expect(tal).toHaveClass(/fearless/);
  await expect(tal).toContainText("G1");
  await expect(page.locator(".health tr", { hasText: "Mid" })).toContainText("2/4");
  await page.locator("#q").fill("Taliyah");
  await page.locator("#q").press("Enter");
  await expect(page.locator(".flash")).toContainText("no available champion");
  // A ban of Azir from game 1 is allowed again in game 2 (bans do not lock).
  await page.locator("#q").fill("Azir");
  await page.locator("#q").press("Enter");
  await expect(page.locator(".slot.ban").first()).toContainText("Azir");
  await expect(page.locator(".flash")).toHaveText("");
  await expect(page.locator(".ledger")).toContainText("Taliyah");
  await page.screenshot({ path: "e2e/shots/game2-fearless.png", fullPage: true });
  expect(errors).toEqual([]);
});
