import { test, expect } from "@playwright/test";
test("Candidates shows the waiting list without a separate Recruits page", async ({
  page,
}) => {
  let items = [
    {
      id: "one",
      channel: "facebook",
      name: "Ana Cruz",
      message: "Could I ask about the exam?",
      seen: false,
    },
    {
      id: "two",
      channel: "gmail",
      name: "Paolo Reyes",
      message: "How much is PRUShield?",
      seen: false,
    },
  ];
  await page.route("**/api/session", (r) =>
    r.fulfill({
      json: {
        mode: "live",
        configured: true,
        authenticated: true,
        publicUntil: Date.now() + 60000,
      },
    }),
  );
  await page.route("**/api/data", (r) =>
    r.fulfill({ json: { candidates: [], activities: [] } }),
  );
  await page.route("**/api/agency", (r) =>
    r.fulfill({
      json: {
        clients: [],
        settings: { enabled: false, facebook: false, gmail: false },
      },
    }),
  );
  await page.route("**/api/recruits?*", (r) => {
    const view = new URL(r.request().url()).searchParams.get("view");
    return r.fulfill({
      json:
        view === "drafts"
          ? { drafts: [] }
          : {
              count: items.length,
              unseen: items.some((item) => !item.seen),
              items: view === "waiting" ? items : undefined,
            },
    });
  });
  await page.route("**/api/recruits", (r) => {
    const body = r.request().postDataJSON();
    if (body.action === "reviewed")
      items = items.filter((x) => x.id !== body.id);
    else
      items = items.map((x) => (x.id === body.id ? { ...x, seen: true } : x));
    return r.fulfill({ json: { ok: true } });
  });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  const menu = page.getByRole("button", { name: "Open page menu" });
  const candidates = page.getByRole("menuitem", {
    name: "Candidates",
    exact: true,
  });
  const badge = '[aria-label="Unseen inquiries"]';
  await expect(menu.locator(badge)).toBeVisible();
  await menu.click();
  await expect(candidates.locator(badge)).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Recruits" })).toHaveCount(0);
  await page.getByRole("menuitem", { name: "Candidates", exact: true }).click();
  await expect(page.getByText(/Public demo until/)).toHaveCount(0);
  await page.getByRole("button", { name: "2 waiting for review" }).click();
  const dialog = page.getByRole("dialog", { name: "Waiting for review" });
  await expect(dialog.getByText("Could I ask about the exam?")).toBeVisible();
  await expect(dialog.getByText("How much is PRUShield?")).toBeVisible();
  await expect(dialog.getByText("Mark as reviewed")).toHaveCount(0);
  const messenger = dialog.getByRole("link", { name: "Open in Messenger" });
  await expect(messenger).toHaveCount(1);
  await expect(messenger).toHaveAttribute(
    "href",
    "/api/recruits?view=messenger&id=one",
  );
  await expect(messenger).toHaveAttribute("target", "_blank");
  await expect(messenger.locator("svg")).toBeVisible();
  await dialog.getByText("Ana Cruz").click();
  await dialog.getByText("Mark as seen").click();
  await expect(dialog.getByText("Mark as reviewed")).toHaveCount(0);
  await dialog.getByText("Ana Cruz").click();
  await expect(dialog.getByText("Mark as seen")).toHaveCount(0);
  await dialog.getByText("Mark as reviewed").click();
  await expect(dialog.getByText("Ana Cruz")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(menu.locator(badge)).toBeVisible();
  const waiting = page.getByRole("button", { name: "1 waiting for review" });
  await waiting.click();
  await dialog.getByText("Paolo Reyes").click();
  await dialog.getByText("Mark as seen").click();
  await expect(page.locator(badge)).toHaveCount(0);
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(waiting).toBeVisible();
  await menu.click();
  await expect(candidates).toBeVisible();
  await expect(candidates.locator(badge)).toHaveCount(0);
  await candidates.click();
  await waiting.click();
  await dialog.getByText("Paolo Reyes").click();
  await dialog.getByText("Mark as reviewed").click();
  await expect(dialog.getByText("No one is waiting for review.")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: "0 waiting for review" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "More actions" }).click();
  await page
    .getByRole("menuitem", { name: "Applications in progress" })
    .click();
  await expect(
    page.getByRole("dialog", { name: "Applications in progress" }),
  ).toBeVisible();
});
