import { expect, test } from "@playwright/test";

test("the home page loads and shows the product name", async ({ page }) => {
  const pageErrors: Error[] = [];
  page.on("pageerror", (error) => pageErrors.push(error));

  const response = await page.goto("/");

  expect(response?.ok()).toBe(true);
  await expect(
    page.getByRole("heading", { level: 1, name: "Event Searcher" }),
  ).toBeVisible();
  expect(pageErrors).toEqual([]);
});
