import { expect, test } from "@playwright/test";

test("customer can log in, order, and follow delivery", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").waitFor();
  await page.getByLabel("Email").fill("customer@example.com");
  await page.getByLabel("Password").fill("DemoPass123!");
  await page.getByRole("main").getByRole("button", { name: "Login" }).click();
  await expect(page.getByRole("button", { name: "Logout" })).toBeVisible({ timeout: 15000 });

  await page.goto("/restaurants");
  await page.getByText("Saffron Kitchen").click();
  await page.getByRole("button", { name: "Add" }).first().click();
  await page.goto("/cart");
  await expect(page.getByText("only one restaurant")).toBeVisible();
  await page.getByRole("button", { name: "Checkout" }).click();
  await page.getByRole("button", { name: "Place order" }).click();
  await expect(page.getByRole("heading", { name: /Track PR/ })).toBeVisible({ timeout: 20000 });
  await expect(page.getByText("Order timeline")).toBeVisible();
  await expect(page.getByText(/restaurant notified/i).first()).toBeVisible();
  await expect(page.getByRole("paragraph").filter({ hasText: /^Restaurant$/ })).toBeVisible();
});
