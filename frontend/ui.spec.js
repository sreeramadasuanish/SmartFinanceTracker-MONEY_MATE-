import { test, expect } from "@playwright/test";

test.use({ channel: "chrome", baseURL: "http://localhost:8080" });

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }, { width: 768, height: 1024 }]) {
  test(`account screen at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto("/");
    await expect(page.locator("#auth-screen")).toBeVisible();
    await expect(page.locator("#auth-title")).toBeVisible();
    await page.locator("#auth-mode-toggle").click();
    await expect(page.locator("#auth-name")).toBeVisible();
    await page.locator("#auth-mode-toggle").click();
    await expect(page.locator("#auth-name")).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    expect(errors).toEqual([]);
  });
}
