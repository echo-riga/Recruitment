import { test, expect, type Page } from "@playwright/test";
test.beforeEach(async ({ page }) => {
  await page.route("**/api/session", (route) =>
    route.request().method() === "GET"
      ? route.fulfill({
          json: { mode: "demo", authenticated: false, configured: false },
        })
      : route.continue(),
  );
});
async function open(page: Page, name: string) {
  const item = page.getByRole("button", { name, exact: true });
  await expect(item).toHaveCSS("height", "56px");
  await item.click();
  await expect(
    page.getByRole("heading", { name, exact: true, level: 1 }),
  ).toBeVisible();
}
test("clients can be added, viewed, edited, searched, and deleted with persistence", async ({
  page,
}) => {
  await page.goto("/");
  await open(page, "Clients");
  await expect(page.getByText("0 clients", { exact: true })).toBeVisible();
  for (const [width, height] of [
    [1440, 900],
    [1024, 768],
    [768, 1024],
  ]) {
    await page.setViewportSize({ width, height });
    const body = await page.locator("tbody").boundingBox();
    const message = await page.getByText("No clients yet").boundingBox();
    const button = await page.locator("tbody button").boundingBox();
    const footer = await page.locator(".MuiTablePagination-root").boundingBox();
    expect(button!.height).toBeGreaterThanOrEqual(64);
    expect(
      Math.abs(
        (message!.y + button!.y + button!.height - body!.y - footer!.y) / 2,
      ),
    ).toBeLessThan(3);
  }
  await page
    .getByRole("table", { name: "Clients" })
    .getByRole("button", { name: "Add client", exact: true })
    .click();
  await page.getByLabel("Name", { exact: false }).fill("Sample Client");
  await page.getByLabel("Email", { exact: true }).fill("client@example.com");
  await page.getByLabel("Phone", { exact: true }).fill("09123456789");
  await page.getByLabel("Address", { exact: true }).fill("Pasig");
  await page
    .getByLabel("Notes", { exact: true })
    .fill("Requested a follow-up.");
  await page.getByRole("button", { name: "Save client", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Add client", exact: true }),
  ).toHaveCount(1);
  await page.reload();
  await open(page, "Clients");
  await page.getByRole("row").filter({ hasText: "Sample Client" }).click();
  await expect(
    page
      .getByRole("dialog", { name: "Client details" })
      .getByText("Pasig", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByRole("combobox", { name: "Status" }).click();
  await page.getByRole("option", { name: "Active", exact: true }).click();
  await page.getByLabel("Phone", { exact: true }).fill("09999999999");
  await page.getByRole("button", { name: "Save client", exact: true }).click();
  await open(page, "Dashboard");
  await page.getByText("Active", { exact: true }).click();
  await expect(page.getByText("Status: Active")).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.locator("tbody")).toContainText("09999999999");
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  const filters = page.getByRole("dialog", { name: "Filter clients" });
  await filters.getByLabel("Address").fill("pasig");
  await filters.getByLabel("Notes").fill("follow-up");
  await expect(filters.getByRole("status")).toHaveText("1 matching clients");
  await filters.getByRole("button", { name: "Apply filters" }).click();
  await expect(page.getByRole("button", { name: "Filters (2)" })).toBeVisible();
  await expect(page.locator("tbody")).toContainText("Sample Client");
  await page.getByRole("button", { name: "Filters (2)" }).click();
  await filters.getByLabel("Address").fill("Makati");
  await expect(filters.getByRole("status")).toHaveText("0 matching clients");
  await filters.getByLabel("How to match").click();
  await page.getByRole("option", { name: "Match any filter" }).click();
  await expect(filters.getByRole("status")).toHaveText("1 matching clients");
  await filters.getByRole("button", { name: "Apply filters" }).click();
  await expect(page.getByText("Matching any filter")).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(
    page.getByRole("button", { name: "Filters", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("textbox", { name: "Search clients" })
    .fill("not present");
  await expect(page.getByText("No clients match your search.")).toBeVisible();
  await page.getByRole("textbox", { name: "Search clients" }).fill("Sample");
  await page.getByRole("row").filter({ hasText: "Sample Client" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("button", { name: "Keep client", exact: true }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page
    .getByRole("button", { name: "Delete client", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await open(page, "Clients");
  await expect(page.getByText("0 clients", { exact: true })).toBeVisible();
});
test("automation settings start off, persist changes, and clearly show disconnected integrations", async ({
  page,
}) => {
  await page.goto("/");
  await open(page, "Settings");
  await expect(
    page.getByText(/No messages are being read or sent/),
  ).toBeVisible();
  await expect(page.getByText("Not connected", { exact: true })).toHaveCount(2);
  const master = page.getByRole("switch", { name: /Allow automations/ });
  const gmail = page.getByRole("switch", { name: /Gmail automation/ });
  const facebook = page.getByRole("switch", {
    name: /Facebook Page automation · Recruitment/,
  });
  await expect(master).not.toBeChecked();
  await expect(gmail).toBeDisabled();
  await master.check();
  await expect(gmail).toBeEnabled();
  await gmail.check();
  await facebook.check();
  const inquiry = page.getByRole("switch", {
    name: /Facebook Page automation · Insurance plans/,
  });
  await expect(inquiry).not.toBeChecked();
  await inquiry.check();
  await page.reload();
  await open(page, "Settings");
  await expect(master).toBeChecked();
  await expect(gmail).toBeChecked();
  await expect(facebook).toBeChecked();
  await expect(inquiry).toBeChecked();
  await master.uncheck();
  await expect(gmail).toBeDisabled();
  await page.reload();
  await open(page, "Settings");
  await expect(master).not.toBeChecked();
});
test("clients and settings fit tablet viewport; API requires authentication", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto("/");
  for (const name of ["Clients", "Settings"]) {
    await open(page, name);
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollHeight <= innerHeight &&
          document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy();
    await page.screenshot({
      path: `test-results/tablet-${name.toLowerCase()}.png`,
    });
  }
  expect((await request.get("/api/agency")).status()).toBe(401);
  expect(
    (
      await request.post("/api/agency", {
        data: {
          type: "settings",
          settings: { enabled: true, gmail: true, facebook: true },
        },
      })
    ).status(),
  ).toBe(401);
});
