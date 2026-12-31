import { test, expect, type Page } from "@playwright/test";
import * as XLSX from "xlsx";
import { readFile } from "node:fs/promises";
import { sampleCandidates } from "../../src/lib/sample";
// Exercise demo workflows independently of any local Neon credentials.
test.beforeEach(async ({ page }) => {
  await page.route("**/api/session", (route) =>
    route.request().method() === "GET"
      ? route.fulfill({
          json: { mode: "demo", authenticated: false, configured: false },
        })
      : route.continue(),
  );
});
async function candidatesPage(page: Page) {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Dashboard", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Recruits", exact: true })
    .click();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Recruits", exact: true }),
  ).toBeVisible();
}

test("résumé ranking uses filtered attachments and keeps draft filters", async ({
  page,
  request,
}) => {
  expect(
    (await request.post("/api/resume/rank", { data: { ids: [] } })).status(),
  ).toBe(401);
  await page.setViewportSize({ width: 375, height: 812 });
  const candidates = sampleCandidates
    .slice(0, 7)
    .map((c, i) => ({ ...c, lastName: i === 6 ? "Other" : "Reyes" }));
  await page.route("**/api/session", (r) =>
    r.fulfill({
      json: { mode: "live", authenticated: true, configured: true },
    }),
  );
  await page.route("**/api/agency", (r) =>
    r.fulfill({
      json: {
        clients: [],
        settings: { enabled: false, gmail: false, facebook: false },
      },
    }),
  );
  await page.route("**/api/data", (r) =>
    r.fulfill({
      json: {
        candidates,
        activities: [],
        storageReady: true,
        resumes: Object.fromEntries(
          candidates.filter((_, i) => i !== 5).map((c) => [c.id, "pdf"]),
        ),
      },
    }),
  );
  const calls: string[][] = [];
  await page.route("**/api/resume/rank", (r) => {
    const { ids, prompt, criteria } = r.request().postDataJSON() as {
      ids: string[];
      prompt?: string;
      criteria?: { groups: unknown[] };
    };
    calls.push(ids);
    return r.fulfill({
      json: {
        criteria: prompt
          ? {
              minimum: prompt.includes("programming")
                ? 0
                : prompt.includes("4 years")
                  ? 48
                  : 24,
              groups: prompt.includes("programming")
                ? [{ label: "Programming", terms: ["Python"] }]
                : [],
              mode: "all",
              source: "AI",
            }
          : undefined,
        rows: ids.map((id) => {
          const months = [24, 60, 23, 36, 0][
            candidates.findIndex((c) => c.id === id)
          ];
          if (criteria?.groups.length)
            return {
              id,
              reading: {
                score: months ? 1 : 3,
                evidence: [months ? "Python" : "Built Python apps"],
                missing: [],
              },
            };
          return months
            ? {
                id,
                reading: {
                  score: months,
                  evidence: [],
                  missing: [],
                  experience: {
                    months,
                    estimated: false,
                    evidence: ["Job history " + months],
                  },
                },
              }
            : { id, problem: "No readable text" };
        }),
      },
    });
  });
  await candidatesPage(page);
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name", { exact: true }).fill("Reyes");
  await dialog.getByRole("button", { name: "Résumé ranking" }).click();
  const rank = dialog.getByRole("button", { name: "Rank résumés" });
  const prompt = dialog.getByRole("textbox", {
    name: "What do you want to look for?",
  });
  const query = "rank them with the employment that has 2+ years";
  await expect(prompt).toHaveValue("");
  await expect(rank).toBeDisabled();
  await expect(
    dialog.getByText(/résumés attached|Only the search prompt/),
  ).toHaveCount(0);
  await prompt.fill(query);
  await rank.click();
  const bars = dialog
    .getByRole("group", { name: "Years of experience" })
    .getByRole("button");
  await expect(bars).toHaveCount(3);
  expect(calls.flat().sort()).toEqual(
    candidates
      .slice(0, 5)
      .map((c) => c.id)
      .sort(),
  );
  await expect(bars.first()).toHaveAccessibleName(
    "Rank 1, Miguel Reyes, 5 yrs",
  );
  await expect(dialog.getByText("Open résumé")).toHaveCount(0);
  await bars.last().hover();
  await expect(dialog.getByText(/Job history 24/)).toBeVisible();
  await expect(dialog.getByText("Open résumé")).toHaveAttribute(
    "href",
    "/api/resume?id=" + candidates[0].id,
  );
  await dialog.getByText("Open résumé").hover();
  await expect(dialog.getByText(/Job history 24/)).toBeVisible();
  await dialog.getByText("Edit prompt").hover();
  await expect(dialog.getByText("Open résumé")).toHaveCount(0);
  await expect(
    dialog.getByText(/Needs review|Below minimum|without a résumé/),
  ).toHaveCount(0);
  await dialog.getByRole("button", { name: "Edit prompt" }).click();
  await expect(prompt).toHaveValue(query);
  await prompt.fill("4 years");
  await rank.click();
  await expect(bars).toHaveCount(1);
  expect(calls.at(-1)).toEqual([candidates[4].id]);
  await dialog.getByRole("button", { name: "Edit prompt" }).click();
  await prompt.fill("Rank candidates with skills of programming");
  await rank.click();
  await expect(
    dialog
      .getByRole("group", { name: "Skill matches" })
      .getByRole("button")
      .first(),
  ).toHaveAccessibleName("Rank 1, Andrea Reyes, 3 pts");
  const first = dialog.getByRole("button", { name: /Rank 1,/ });
  await expect(dialog.getByText("Built Python apps")).toHaveCount(0);
  await first.focus();
  await expect(dialog.getByText("Built Python apps")).toBeVisible();
  await first.press("Tab");
  await expect(dialog.getByText("Open résumé")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog.getByText("Open résumé")).toHaveCount(0);
  await first.click();
  await expect(dialog.getByText("Built Python apps")).toBeVisible();
  await expect(
    dialog.getByText(/Search terms|AI search|Local search/),
  ).toHaveCount(0);
  await dialog.getByRole("button", { name: "Back to filters" }).click();
  await expect(dialog.getByLabel("Name", { exact: true })).toHaveValue("Reyes");
});

for (const touch of [false, true]) {
  test.describe(touch ? "Touch calendar" : "PC calendar", () => {
    test.use({
      hasTouch: touch,
      viewport: touch
        ? { width: 768, height: 1024 }
        : { width: 1440, height: 1000 },
    });
    test("MUI calendar saves a selected birth date and dropdown selection", async ({
      page,
    }) => {
      await page.clock.setFixedTime(new Date("2026-12-12T04:00:00Z"));
      await candidatesPage(page);
      await page
        .getByRole("button", { name: "Add candidate", exact: true })
        .click();
      await page.getByLabel("First name", { exact: false }).fill("Calendar");
      await page.getByLabel("Last name", { exact: false }).fill("Test");
      await page.getByLabel("Age", { exact: true }).fill("30");
      await page.getByRole("button", { name: "Choose birth date" }).click();
      await expect(
        page.getByRole("radio", {
          name: String(new Date().getFullYear() + 1),
          exact: true,
        }),
      ).toBeDisabled();
      await page.getByRole("radio", { name: "2005", exact: true }).click();
      await page.getByRole("radio", { name: "February", exact: true }).click();
      await page.getByRole("gridcell", { name: "1", exact: true }).click();
      await page.getByRole("button", { name: "OK", exact: true }).click();
      await expect(page.getByLabel("Age", { exact: true })).toHaveValue("21");
      await expect(page.getByLabel("Age", { exact: true })).not.toBeEditable();
      await page
        .getByRole("combobox", { name: "Exam result", exact: true })
        .click();
      await page.getByRole("option", { name: "Passed", exact: true }).click();
      await page
        .getByRole("button", { name: "Save candidate", exact: true })
        .click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await page
        .getByRole("textbox", { name: "Search candidates" })
        .fill("Calendar Test");
      await page.getByRole("row").filter({ hasText: "Calendar Test" }).click();
      await expect(
        page.getByRole("dialog").getByText("2005-02-01", { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole("dialog").getByText("Passed", { exact: true }),
      ).toBeVisible();
    });
  });
}

test("simple navigation, four stats, paginated table, candidate view and edit", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(
    page.getByRole("heading", { level: 1, name: "Dashboard" }),
  ).toBeVisible();
  await expect(page.locator("main section")).toHaveCount(4);
  await expect(page.getByRole("table")).toHaveCount(0);
  await expect(page.getByRole("navigation").getByRole("button")).toHaveCount(5);
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Recruits", exact: true })
    .click();
  await expect(page.locator("tbody tr")).toHaveCount(10);
  await page.getByRole("button", { name: "Go to next page" }).click();
  await expect(page.getByText("11–20 of 24")).toBeVisible();
  await page
    .getByRole("textbox", { name: "Search candidates" })
    .fill("Isabella");
  await page.getByRole("row").filter({ hasText: "Isabella Reyes" }).click();
  const details = page.getByRole("dialog", { name: "Candidate details" });
  await expect(
    details.getByText("Business Administration", { exact: true }),
  ).toBeVisible();
  await details.getByRole("button", { name: "Edit", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Notes", exact: true })
    .fill("Updated in browser test");
  await page.getByRole("button", { name: "Save candidate" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("row").filter({ hasText: "Isabella Reyes" }).click();
  await expect(
    page.getByRole("dialog").getByText("Updated in browser test"),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  expect(errors).toEqual([]);
});

test("multi-factor filters apply from a modal and export every matching record", async ({
  page,
}) => {
  await candidatesPage(page);
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  await page.getByLabel("Area of residence", { exact: true }).fill("Pasig");
  await page
    .getByRole("combobox", { name: "Exam result", exact: true })
    .click();
  await page.getByRole("option", { name: "Passed", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("3 matching candidates");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("tbody tr")).toHaveCount(3);
  for (const [label, format] of [
    ["Export Excel", "xlsx"],
    ["Export CSV", "csv"],
  ] as const) {
    await page.getByRole("button", { name: "More actions" }).click();
    const pending = page.waitForEvent("download");
    await page.getByRole("menuitem", { name: label }).click();
    const download = await pending;
    const bytes = await readFile((await download.path())!);
    if (format === "xlsx") {
      const wb = XLSX.read(bytes, { type: "buffer" });
      expect(
        XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]]),
      ).toHaveLength(3);
    } else expect(bytes.toString("utf8").split("\r\n")).toHaveLength(4);
  }
  await page
    .getByRole("button", { name: "Clear filters", exact: true })
    .click();
  await expect(page.getByText("24 candidates", { exact: true })).toBeVisible();
});

test("add and delete use dialogs; deleting the last record persists", async ({
  page,
}) => {
  await page.goto("/");
  await page.evaluate(
    (c) =>
      localStorage.setItem(
        "rdfs-demo-v1",
        JSON.stringify({ candidates: [c], activities: [] }),
      ),
    sampleCandidates[0],
  );
  await candidatesPage(page);
  await page.getByRole("button", { name: "Add candidate" }).click();
  await page.getByLabel("First name", { exact: false }).fill("Test");
  await page.getByLabel("Last name", { exact: false }).fill("Advisor");
  await page.getByLabel("Email", { exact: true }).fill("advisor@example.com");
  await page.getByRole("button", { name: "Save candidate" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("row").filter({ hasText: "Test Advisor" }).click();
  await expect(page.getByRole("dialog")).toContainText("--");
  await expect(page.getByRole("dialog")).not.toContainText("Not recorded");
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("button", { name: "Keep candidate" }).click();
  await expect(
    page.getByRole("dialog", { name: "Candidate details" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page
    .getByRole("button", { name: "Delete candidate", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("row").filter({ hasText: "Isabella Reyes" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page
    .getByRole("button", { name: "Delete candidate", exact: true })
    .click();
  await expect(page.getByText("0 candidates", { exact: true })).toBeVisible();
  await candidatesPage(page);
  await expect(page.getByText("0 candidates", { exact: true })).toBeVisible();
});

test("reviewed CSV and multi-worksheet Excel imports remain available in a modal", async ({
  page,
}) => {
  await candidatesPage(page);
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Import spreadsheet" }).click();
  const csv =
    "First name,Last name,Email,Area of residence,Exam result,Age\nTest,Candidate,test@example.com,Cebu,Passed,30\nMiguel,Santos,sample2@example.com,Cebu,,\nIsabella,Reyes,,,Passed,30\nInvalid,Age,bad@example.com,Cebu,Passed,200";
  await page.getByLabel("Upload candidate spreadsheet").setInputFiles({
    name: "test.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv),
  });
  await page.getByRole("button", { name: "Review records" }).click();
  await expect(
    page.locator("tbody tr").filter({ hasText: "New candidate" }),
  ).toHaveCount(1);
  await expect(
    page.locator("tbody tr").filter({ hasText: "Possible duplicate" }),
  ).toHaveCount(1);
  await expect(
    page.locator("tbody tr").filter({ hasText: "Invalid record" }),
  ).toHaveCount(1);
  await page.getByRole("button", { name: "Confirm import" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("textbox", { name: "Search candidates" }).fill("Miguel");
  await expect(page.locator("tbody")).toContainText("Cebu");
  await expect(page.locator("tbody")).toContainText("Passed");
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([["Other information"], ["Not candidates"]]),
    "Notes",
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([
      ["First name", "Last name", "Email", "Birth date"],
      [
        "Excel",
        "Candidate",
        "excel@example.com",
        new Date(Date.UTC(1995, 9, 20)),
      ],
    ]),
    "Recruits",
  );
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Import spreadsheet" }).click();
  await page.getByLabel("Upload candidate spreadsheet").setInputFiles({
    name: "recruits.xlsx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: XLSX.write(wb, { type: "buffer", bookType: "xlsx" }),
  });
  await page.getByRole("combobox", { name: "Worksheet", exact: true }).click();
  await page.getByRole("option", { name: "Recruits", exact: true }).click();
  await expect(page.getByRole("dialog").locator("tbody")).toContainText(
    "1995-10-20",
  );
  await page.getByRole("button", { name: "Review records" }).click();
  await page.getByRole("button", { name: "Confirm import" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("tablet and PC layouts have large controls and no page overflow", async ({
  page,
}) => {
  for (const [width, height, name] of [
    [1440, 1000, "pc"],
    [1024, 768, "tablet-landscape"],
    [768, 1024, "tablet-portrait"],
  ] as const) {
    await page.setViewportSize({ width, height });
    await candidatesPage(page);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollHeight <= innerHeight,
      ),
    ).toBeTruthy();
    expect((await page.locator("main").boundingBox())!.height).toBe(height);
    await expect(
      page.getByRole("button", { name: "Go to next page" }),
    ).toBeInViewport();
    const textSize = await page
      .locator("tbody td")
      .first()
      .evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
    expect(textSize).toBeGreaterThanOrEqual(16);
    expect(
      (await page.getByRole("button", { name: "Add candidate" }).boundingBox())!
        .height,
    ).toBeGreaterThanOrEqual(48);
    await page.screenshot({
      path: `test-results/${name}-candidates.png`,
      fullPage: true,
    });
    await page.getByRole("button", { name: "Filters", exact: true }).click();
    await expect(
      page.getByRole("dialog", { name: "Filter candidates" }),
    ).toBeVisible();
    await expect(page.locator(".MuiDialog-container")).toHaveCSS(
      "opacity",
      "1",
    );
    await expect(
      page.getByRole("button", { name: "Apply filters" }),
    ).toBeInViewport();
    await page.screenshot({
      path: `test-results/${name}-filters.png`,
      fullPage: true,
    });
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
  }
});

test("database API denies unsigned read, write, and delete requests", async ({
  request,
}) => {
  expect((await request.get("/api/data")).status()).toBe(401);
  expect(
    (
      await request.post("/api/data", {
        data: { type: "filter", criteria: "all", count: 0 },
      })
    ).status(),
  ).toBe(401);
  expect(
    (
      await request.post("/api/data", {
        data: { type: "delete", id: sampleCandidates[0].id },
      })
    ).status(),
  ).toBe(401);
  expect(
    (
      await request.post("/api/session", {
        headers: { Origin: "https://other.example" },
        data: { email: "x", password: "y" },
      })
    ).status(),
  ).toBe(403);
});

test("Client and recruit sources default to Manual and survive reload", async ({
  page,
}) => {
  await page.goto("/");
  for (const [section, noun, source] of [
    ["Clients", "client", "Referral"],
    ["Recruits", "candidate", "Walk-in"],
  ]) {
    const navigate = () =>
      page
        .getByRole("navigation")
        .getByRole("button", { name: section, exact: true })
        .click();
    await navigate();
    await page
      .getByRole("button", { name: "Add " + noun })
      .first()
      .click();
    const form = page.getByRole("dialog");
    const field = form.getByRole("combobox", { name: "Source" });
    await expect(field).toHaveText("Manual");
    await field.click();
    await expect(page.getByRole("option")).toHaveText([
      "Manual",
      "Gmail",
      "Facebook Hire",
      "Facebook Inquire",
      "Website",
      "Referral",
      "Walk-in",
    ]);
    await page.getByRole("option", { name: source }).click();
    if (noun === "client") await form.getByLabel(/^Name/).fill("Aaa Demo");
    else {
      await form.getByLabel("First name").fill("Aaa");
      await form.getByLabel("Last name").fill("Demo");
    }
    await form.getByRole("button", { name: "Save " + noun }).click();
    await expect(form).toHaveCount(0);
    await page.reload();
    await navigate();
    const row = page.getByRole("row").filter({ hasText: "Aaa Demo" });
    await expect(row).toContainText(source);
    await row.locator("td").first().click();
    await expect(form).toContainText(source);
    await page.reload();
  }
});
