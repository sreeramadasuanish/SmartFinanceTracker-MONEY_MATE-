import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/tests/ui-harness.html");
});

test("financial navigation, tables and charts render", async ({ page }, testInfo) => {
  await expect(page.getByRole("heading", { name: "Home" })).toBeVisible();
  await expect(page.getByText("Lunch", { exact: true }).first()).toBeVisible();
  await page.getByRole("link", { name: "Review", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Transactions to review" })).toBeVisible();
  await page.setViewportSize({ width: 1600, height: 800 });
  await page.screenshot({ path: testInfo.outputPath("review.png"), fullPage: true });
  await page.getByLabel("Search descriptions").fill("missing");
  await expect(page.getByText("You’re all caught up.")).toBeVisible();
  await page.getByLabel("Search descriptions").clear();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Category saved.");
  await page.getByRole("link", { name: "Transactions", exact: true }).click();
  await expect(page.getByRole("heading", { name: "All transactions" })).toBeVisible();
  await page.getByRole("link", { name: "Insights" }).click();
  await expect(page.getByRole("img", { name: "Category spending chart" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Monthly spending chart" })).toBeVisible();
  await page.getByRole("link", { name: "Budgets" }).click();
  await expect(page.getByRole("heading", { name: "Budget progress" })).toBeVisible();
  await page.getByRole("combobox", { name: "Category", exact: true }).selectOption("1");
  await page.getByLabel("Limit (INR)").fill("600");
  await page.getByRole("button", { name: "Save budget" }).click();
  await expect(page.getByRole("status")).toContainText("Budget saved.");
});

test("upload selection and responsive navigation", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("link", { name: "Upload", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Upload transactions" })).toBeVisible();
  await page.locator('input[type="file"]').setInputFiles({
    name: "statement.csv", mimeType: "text/csv", buffer: Buffer.from("Date,Description,Amount\n2026-09-12,Lunch,120")
  });
  await expect(page.getByText(/1 transactions added/)).toBeVisible();
  await page.locator('input[type="file"]').setInputFiles({
    name: "mapping.csv", mimeType: "text/csv", buffer: Buffer.from("Date,Description,Amount\n2026-09-12,Lunch,120")
  });
  await expect(page.getByRole("heading", { name: "Match your columns" })).toBeVisible();
  await page.getByRole("button", { name: "Retry with these columns" }).click();
  await expect(page.getByText(/1 transactions added/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
});
