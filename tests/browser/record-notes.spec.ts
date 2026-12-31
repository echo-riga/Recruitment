import { test, expect } from "@playwright/test";
import { sampleCandidates } from "../../src/lib/sample";

for (const name of ["Clients", "Recruits"] as const) {
  test(
    name + " quick notes stay compact and searchable and preserve other fields",
    async ({ page }) => {
      const client = name === "Clients";
      const original = client
        ? {
            id: crypto.randomUUID(),
            name: "Alex Smith",
            phone: "09123456789",
            email: "alex@example.org",
            address: "Pasig",
            status: "Active",
            notes: "",
            updatedAt: new Date().toISOString(),
          }
        : sampleCandidates[0];
      let row = { ...original };
      let conflict = true;
      const note =
        "Check in on Thursday after the meeting with the regional team.\nDiscuss annual renewal.";
      await page.route("**/api/session", (r) =>
        r.fulfill({
          json: { mode: "live", authenticated: true, configured: true },
        }),
      );
      await page.route("**/api/data", (r) =>
        r.fulfill({
          json: { candidates: client ? [] : [row], activities: [] },
        }),
      );
      await page.route("**/api/agency", (r) =>
        r.fulfill({
          json: {
            clients: client ? [row] : [],
            settings: { enabled: false, facebook: false, gmail: false },
          },
        }),
      );
      await page.route("**/api/contacts?*", (r) =>
        r.fulfill({
          json: {
            sources: {},
            mail: { waiting: 0, total: 0, reviewed: 0, monthly: 0 },
          },
        }),
      );
      await page.route("**/api/recruits?*", (r) =>
        r.fulfill({ json: { count: 0, mailCount: 0 } }),
      );
      await page.route("**/api/notes", (r) => {
        expect(r.request().method()).toBe("PATCH");
        expect(r.request().postDataJSON()).toEqual({
          kind: client ? "client" : "recruit",
          id: row.id,
          previous: row.notes,
          notes: note,
        });
        if (conflict) {
          conflict = false;
          return r.fulfill({ status: 409, json: { error: "Notes changed" } });
        }
        row = { ...row, notes: note };
        return r.fulfill({ json: row });
      });
      await page.setViewportSize({ width: 768, height: 1024 });
      const open = async () => {
        await page.goto("/");
        await page
          .getByRole("navigation")
          .getByRole("button", { name, exact: true })
          .click();
      };
      await open();
      const table = page.getByRole("table", { name });
      await expect(
        table.getByRole("columnheader", { name: "Notes" }),
      ).toBeVisible();
      await expect(
        table.getByRole("button", { name: /View contact/ }),
      ).toHaveCount(0);
      const recordRow = table.locator("tbody tr");
      await expect(table.getByRole("columnheader")).toHaveText(
        client
          ? ["Name", "Phone", "Email", "Status", "Notes"]
          : [
              "Name",
              "Phone",
              "Exam result",
              "Status",
              "Notes",
              "R\u00e9sum\u00e9",
            ],
      );
      await expect(recordRow).toContainText(original.phone);
      await recordRow.locator("td").first().click();
      const details = page.getByRole("dialog");
      if ("address" in original)
        await expect(details).toContainText(original.address);
      else
        for (const value of [
          original.degree,
          original.email,
          original.employment,
        ])
          if (value) await expect(details).toContainText(value);
      await expect(
        details.getByRole("button", { name: "View contact" }),
      ).toBeVisible();
      await details.getByRole("button", { name: "Close", exact: true }).click();
      await expect(details).toHaveCount(0);
      const edit = table.getByRole("button", { name: /Edit notes for/ });
      const height = (await table.locator("tbody tr").boundingBox())!.height;
      await edit.click();
      const dialog = page.getByRole("dialog");
      const field = dialog.getByRole("textbox", { name: "Notes" });
      await expect(field).toHaveValue(original.notes);
      await field.fill(note);
      await dialog.getByRole("button", { name: "Save notes" }).click();
      await expect(dialog.getByText("Notes changed")).toBeVisible();
      await expect(field).toHaveValue(note);
      await field.press("Control+Enter");
      await expect(dialog).toHaveCount(0);
      await expect(edit).toContainText("annual renewal");
      expect((await table.locator("tbody tr").boundingBox())!.height).toBe(
        height,
      );
      await open();
      const search = page.getByRole("textbox", { name: /Search/ });
      await search.fill("not a match");
      await expect(edit).toHaveCount(0);
      await search.fill("ANNUAL RENEWAL");
      await expect(edit).toBeVisible();
      await expect(
        table.getByText(original.status, { exact: true }),
      ).toBeVisible();
      await edit.press("Enter");
      await expect(field).toHaveValue(note);
      await field.fill("Discard");
      await dialog.getByRole("button", { name: "Cancel" }).click();
      await expect(edit).toContainText("renewal");
    },
  );
}
