import { test, expect } from "@playwright/test";
import { sampleCandidates } from "../../src/lib/sample";

test("Ten compact rows fit on desktop and tablet with fixed pagination", async ({
  page,
}) => {
  const clients = Array.from({ length: 11 }, (_, n) => ({
    id: crypto.randomUUID(),
    name: "Client with a long name " + n,
    phone: "09123456789",
    email: "client" + n + "@example.org",
    address: "",
    notes: "",
    status: "Did Not Proceed",
    updatedAt: new Date().toISOString(),
  }));
  await page.route("**/api/session", (r) =>
    r.fulfill({
      json: { mode: "live", authenticated: true, configured: true },
    }),
  );
  await page.route("**/api/data", (r) =>
    r.fulfill({ json: { candidates: sampleCandidates, activities: [] } }),
  );
  await page.route("**/api/agency", (r) =>
    r.fulfill({
      json: {
        clients,
        settings: { enabled: false, facebook: false, gmail: false },
      },
    }),
  );
  await page.route("**/api/contacts?*", (r) =>
    r.fulfill({
      json: {
        sources: { directory: 11 },
        mail: { waiting: 11, total: 11, monthly: 11, reviewed: 0 },
      },
    }),
  );
  await page.route("**/api/recruits?*", (r) => {
    const p = new URL(r.request().url()).searchParams;
    const start = Number(p.get("page")) * 10;
    return r.fulfill({
      json:
        p.get("view") === "mailbox"
          ? null
          : {
              count: 11,
              mailCount: 11,
              total: 11,
              items: clients
                .slice(start, start + Number(p.get("size") || 25))
                .map((c) => ({
                  ...c,
                  category: "client",
                  sender: c.email,
                  receivedAt: c.updatedAt,
                  channel: p.has("folder") ? "website" : "facebook",
                  pageKind: "inquiry",
                  subject: "A long subject ".repeat(5),
                  message: "Message body ".repeat(10),
                })),
            },
    });
  });
  await page.goto("/");
  await expect(page.getByText("Manual", { exact: true })).toBeVisible();
  for (const name of ["Recruits", "Clients", "For Review", "Mails"]) {
    await page
      .getByRole("navigation")
      .getByRole("button", { name, exact: true })
      .click();
    const rows = page.locator("tbody tr");
    await expect(rows).toHaveCount(10);
    await expect(
      page.locator(".MuiTablePagination-root").getByRole("combobox"),
    ).toHaveCount(0);
    for (const [width, height] of [
      [1920, 946],
      [2560, 1440],
      [1366, 768],
      [1024, 768],
      [768, 1024],
      [1280, 720],
    ]) {
      await page.setViewportSize({ width, height });
      if (name === "Mails" || name === "For Review") {
        const columns = await page
          .getByRole("columnheader")
          .evaluateAll((cells) =>
            Object.fromEntries(
              cells.map((cell) => [cell.textContent, cell.clientWidth]),
            ),
          );
        if (name === "Mails") {
          expect(columns).not.toHaveProperty("Source");
          expect(columns.Email).toBeGreaterThan(0);
          expect(columns.Subject).toBeGreaterThan(0);
        } else {
          expect(columns.Source).toBeGreaterThan(0);
          expect(columns.Source).toBeLessThanOrEqual(130);
        }
        const { Message, ...rest } = columns;
        expect(Message).toBeGreaterThan(Math.max(...Object.values(rest)));
      }
      await expect(rows.last(), name + " " + width).toBeInViewport({
        ratio: 0.99,
        timeout: 1400,
      });
      const gap = await page
        .locator(".MuiTableContainer-root")
        .evaluate(
          (container) =>
            container.clientHeight -
            container.querySelector("table")!.getBoundingClientRect().height,
        );
      expect(Math.abs(gap), name + " " + width).toBeLessThan(3);
    }
    await page.getByRole("button", { name: "Go to next page" }).click();
    await expect(page.locator(".MuiTablePagination-root")).toContainText("11–");
  }
});
