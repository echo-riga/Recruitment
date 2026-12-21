import { test, expect, type Page } from "@playwright/test";
import { sampleCandidates } from "../../src/lib/sample";
const gate = () => {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
};
async function open(page: Page, name: string) {
  await page.getByRole("button", { name: "Open page menu" }).click();
  await page.getByRole("menuitem", { name, exact: true }).click();
}
test("startup and background page loads always show readable progress", async ({
  page,
}) => {
  const session = gate(),
    records = gate(),
    agency = gate();
  await page.route("**/api/session", async (route) => {
    await session.promise;
    await route.fulfill({
      json: { mode: "live", authenticated: true, configured: true },
    });
  });
  await page.route("**/api/data", async (route) => {
    await records.promise;
    await route.fulfill({
      json: { candidates: sampleCandidates, activities: [] },
    });
  });
  await page.route("**/api/agency", async (route) => {
    await agency.promise;
    await route.fulfill({
      json: {
        clients: [],
        settings: { enabled: false, gmail: false, facebook: false },
      },
    });
  });
  await page.goto("/");
  await expect(page.getByRole("status")).toContainText("Loading records");
  const status = page.getByRole("status");
  await expect(status).toHaveCSS("color", "rgb(181, 34, 54)");
  const dots = status.locator("span");
  await expect(dots).toHaveCount(3);
  await expect(dots.first()).toHaveCSS("animation-name", "recordDot");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(dots.first()).toHaveCSS("animation-name", "none");
  session.release();
  await expect(page.getByRole("status")).toContainText("Loading records");
  records.release();
  await expect(
    page.getByRole("heading", { name: "Dashboard", exact: true }),
  ).toBeVisible();
  await open(page, "Clients");
  await expect(page.getByRole("status")).toContainText("Loading clients");
  await open(page, "Settings");
  await expect(page.getByRole("status")).toContainText("Loading settings");
  agency.release();
  await expect(
    page.getByRole("switch", { name: /Allow automations/ }),
  ).toBeVisible();
  await expect(page.getByRole("progressbar")).toHaveCount(0);
});
test("sign-in, record retrieval, and sign-out identify the current action", async ({
  page,
}) => {
  const login = gate(),
    records = gate(),
    logout = gate();
  await page.route("**/api/session", async (route) => {
    if (route.request().method() === "GET")
      await route.fulfill({
        json: { mode: "live", authenticated: false, configured: true },
      });
    else if (route.request().method() === "POST") {
      expect(route.request().postDataJSON()).toEqual({
        email: "admin@example.org",
        password: "p".repeat(20),
      });
      await login.promise;
      await route.fulfill({ json: { ok: true } });
    } else {
      await logout.promise;
      await route.fulfill({ json: { ok: true } });
    }
  });
  await page.route("**/api/data", async (route) => {
    await records.promise;
    await route.fulfill({ json: { candidates: [], activities: [] } });
  });
  await page.route("**/api/agency", (route) =>
    route.fulfill({
      json: {
        clients: [],
        settings: { enabled: false, gmail: false, facebook: false },
      },
    }),
  );
  await page.goto("/");
  const signIn = page.getByRole("button", { name: "Login", exact: true });
  await expect(signIn).toBeVisible();
  await page.getByLabel("Email").fill("admin@example.org");
  await page.getByLabel("Password").fill("p".repeat(20));
  await signIn.click();
  await expect(signIn.getByRole("progressbar")).toBeVisible();
  await expect(signIn).toBeDisabled();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  login.release();
  await expect(signIn.getByRole("progressbar")).toBeVisible();
  records.release();
  await expect(
    page.getByRole("heading", { name: "Dashboard", exact: true }),
  ).toBeVisible();
  await open(page, "Sign out");
  await expect(
    page.getByRole("progressbar", { name: "Signing out" }),
  ).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  logout.release();
  await expect(
    page.getByRole("heading", { name: "RDFS sign in" }),
  ).toBeVisible();
  await expect(page.getByLabel("Password")).toHaveValue("");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
test("candidate saving prevents duplicate submissions; failed deletion restores controls", async ({
  page,
}) => {
  const saving = gate();
  let posts = 0;
  let rows = [...sampleCandidates];
  await page.route("**/api/session", (route) =>
    route.fulfill({
      json: { mode: "live", authenticated: true, configured: true },
    }),
  );
  await page.route("**/api/agency", (route) =>
    route.fulfill({
      json: {
        clients: [],
        settings: { enabled: false, gmail: false, facebook: false },
      },
    }),
  );
  await page.route("**/api/data", async (route) => {
    if (route.request().method() === "GET")
      await route.fulfill({ json: { candidates: rows, activities: [] } });
    else {
      posts++;
      const body = route.request().postDataJSON();
      if (body.type === "save") {
        await saving.promise;
        rows = rows.map((c) =>
          c.id === body.candidate.id ? body.candidate : c,
        );
        await route.fulfill({ json: { ok: true } });
      } else
        await route.fulfill({
          status: 503,
          json: { error: "Unable to delete. Please retry." },
        });
    }
  });
  await page.goto("/");
  await open(page, "Candidates");
  await page.getByRole("row").filter({ hasText: "Adrian Valdez" }).click();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByLabel("Notes", { exact: true }).fill("Saved after waiting");
  await page
    .getByRole("button", { name: "Save candidate", exact: true })
    .click();
  const saveButton = page.getByRole("button", {
    name: "Save candidate",
    exact: true,
  });
  await expect(saveButton.getByRole("progressbar")).toBeVisible();
  await expect(saveButton).toBeDisabled();
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await page.keyboard.press("Enter");
  expect(posts).toBe(1);
  saving.release();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("row").filter({ hasText: "Adrian Valdez" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page
    .getByRole("button", { name: "Delete candidate", exact: true })
    .click();
  await expect(
    page
      .getByRole("dialog", { name: "Delete candidate?", exact: true })
      .getByRole("alert"),
  ).toContainText("Unable to delete");
  await expect(
    page.getByRole("button", { name: "Delete candidate", exact: true }),
  ).toBeEnabled();
  await expect(
    page
      .getByRole("button", { name: "Delete candidate", exact: true })
      .getByRole("progressbar"),
  ).toHaveCount(0);
});
test("settings save shows progress and failed initial loads can be retried", async ({
  page,
}) => {
  const saving = gate();
  let fail = true;
  await page.route("**/api/session", (route) =>
    route.fulfill({
      json: { mode: "live", authenticated: true, configured: true },
    }),
  );
  await page.route("**/api/data", (route) =>
    route.fulfill({ json: { candidates: [], activities: [] } }),
  );
  await page.route("**/api/agency", async (route) => {
    if (route.request().method() === "POST") {
      await saving.promise;
      await route.fulfill({ json: { ok: true } });
    } else if (fail)
      await route.fulfill({
        status: 503,
        json: { error: "Unable to load settings." },
      });
    else
      await route.fulfill({
        json: {
          clients: [],
          settings: { enabled: false, gmail: false, facebook: false },
        },
      });
  });
  await page.goto("/");
  await open(page, "Settings");
  await expect(
    page.getByRole("alert").filter({ hasText: "Unable to load settings" }),
  ).toContainText("Unable to load settings");
  fail = false;
  await page.getByRole("button", { name: "Retry loading" }).click();
  await page.getByRole("switch", { name: /Allow automations/ }).click();
  await expect(page.getByRole("status")).toContainText("Saving");
  await expect(
    page.getByRole("progressbar", { name: "Saving settings" }),
  ).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  saving.release();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.getByRole("switch", { name: /Allow automations/ }),
  ).toBeChecked();
});
