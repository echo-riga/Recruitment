import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("client spreadsheet import reviews records and exports filtered results", async ({
  page,
}) => {
  await page.route("**/api/session", (route) =>
    route.request().method() === "GET"
      ? route.fulfill({
          json: { mode: "demo", authenticated: false, configured: false },
        })
      : route.continue(),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Open page menu" }).click();
  await page.getByRole("menuitem", { name: "Clients", exact: true }).click();
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Import spreadsheet" }).click();
  await page
    .getByLabel("Upload client spreadsheet")
    .setInputFiles({
      name: "clients.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(
        "Name,Email,Phone,Address,Notes\nAna Cruz,ana@example.com,09123456789,Pasig,=test\nBen Santos,ben@example.com,09999999999,Makati,Hello",
      ),
    });
  await page.getByRole("button", { name: "Review records" }).click();
  await expect(page.getByRole("dialog").getByText("New client")).toHaveCount(2);
  await page.getByRole("button", { name: "Confirm import" }).click();
  await expect(page.locator("tbody")).toContainText("Ana Cruz");
  await expect(page.locator("tbody")).toContainText("Ben Santos");
  await page.getByRole("textbox", { name: "Search clients" }).fill("Ana");
  await page.getByRole("button", { name: "More actions" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "Export CSV" }).click();
  const csv = await readFile(await (await download).path(), "utf8");
  expect(csv).toContain("Ana Cruz");
  expect(csv).not.toContain("Ben Santos");
  expect(csv).toContain("'=test");
});
