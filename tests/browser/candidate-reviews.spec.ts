import { test, expect } from "@playwright/test";
test("Candidates shows the waiting list without a separate Recruits page", async ({
  page,
}) => {
  let items = [
    {
      id: "one",
      destination: {
        name: "RDFS Hire Testing",
        href: "/api/recruits?view=messenger&id=one",
        photo: "/brand/rdfs.png",
      },
      category: "general",
      channel: "facebook",
      name: "Ana Cruz",
      message: "Could I ask about the exam?",
      reviewed: false,
    },
    {
      id: "two",
      destination: {
        name: "office@example.org",
        href: "https://mail.google.com/mail/?authuser=office%40example.org#all/abcdef0123456789",
      },
      category: "general",
      channel: "gmail",
      name: "Paolo Reyes",
      message: "How much is PRUShield?",
      reviewed: false,
    },
    {
      id: "app",
      category: "candidate",
      channel: "gmail",
      name: "Ana Cruz",
      message: "Application in progress",
      missing: ["Birth date", "Course"],
      fields: [["Email", "ana@example.org"]],
      reviewed: false,
    },
    {
      id: "quote",
      destination: {
        name: "RDFS Inquire Testing",
        href: "/api/recruits?view=messenger&id=quote",
      },
      category: "client",
      channel: "facebook",
      name: "Ana Cruz",
      message: "PRUShield",
      missing: [],
      fields: [["Address", "123 Main St, Pasig"]],
      reviewed: false,
    },
  ];
  await page.route("**/api/session", (r) =>
    r.fulfill({
      json: {
        mode: "live",
        configured: true,
        authenticated: true,
        remaining: 3600,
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
    const params = new URL(r.request().url()).searchParams;
    const view = params.get("view");
    if (view === "mailbox") {
      return r.fulfill({
        json: {
          email: "new@example.org",
          name: "Connected Owner",
          photo: "/brand/rdfs.png",
        },
      });
    }
    const pending = items.filter((item) => !item.reviewed);
    return r.fulfill({
      json:
        view === "drafts"
          ? { drafts: [] }
          : {
              count: pending.length,
              unseen: pending.length > 0,
              counts: Object.fromEntries(
                ["candidate", "client", "general"].map((tab) => [
                  tab,
                  pending.filter((x) => x.category === tab).length,
                ]),
              ),
              items:
                view === "waiting"
                  ? items
                      .filter((x) => x.category === params.get("tab"))
                      .map((x) => ({ ...x, version: x.id }))
                  : undefined,
            },
    });
  });
  await page.route("**/api/recruits", (r) => {
    const body = r.request().postDataJSON();
    expect(body.version).toBe(body.id);
    if (body.action === "delete") items = items.filter((x) => x.id !== body.id);
    else {
      expect(body.action).toBe("reviewed");
      items = items.map((x) =>
        x.id === body.id ? { ...x, reviewed: true } : x,
      );
    }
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
  await page.getByRole("button", { name: "4 waiting for review" }).click();
  const dialog = page.getByRole("dialog", { name: "Waiting for review" });
  await expect(dialog.getByRole("tab")).toHaveCount(3);
  await expect(dialog.getByText("2 fields missing")).toBeVisible();
  await dialog.getByText("Ana Cruz").click();
  await expect(
    dialog.getByText("Still needed: Birth date, Course"),
  ).toBeVisible();
  await expect(dialog.getByText("ana@example.org")).toBeVisible();
  await expect(dialog.getByText("Mark as seen")).toHaveCount(0);
  await dialog.getByText("Mark as reviewed").click();
  await expect(dialog.getByText("Reviewed", { exact: true })).toBeVisible();
  await expect(
    dialog.getByRole("tab", { name: /0 Candidates/i }),
  ).toBeVisible();
  await expect(
    dialog.getByRole("tab", { name: /1 Potential clients/i }),
  ).toBeVisible();
  await dialog.getByRole("tab", { name: /potential clients/i }).click();
  await expect(dialog.getByText("Complete")).toBeVisible();
  await expect(
    dialog.getByRole("link", {
      name: /Open in Messenger.*RDFS Inquire Testing/,
    }),
  ).toHaveAttribute("href", "/api/recruits?view=messenger&id=quote");
  await dialog.getByText("PRUShield", { exact: true }).click();
  await expect(dialog.getByText("123 Main St, Pasig")).toBeVisible();
  await dialog.getByText("Mark as reviewed").click();
  await expect(
    dialog.getByRole("tab", { name: /0 Potential clients/i }),
  ).toBeVisible();
  await expect(dialog.getByText("Ana Cruz")).toBeVisible();
  await dialog.getByRole("tab", { name: /general inquiries/i }).click();
  await expect(dialog.getByText("Could I ask about the exam?")).toBeVisible();
  await expect(dialog.getByText("How much is PRUShield?")).toBeVisible();
  await expect(dialog.getByText("Mark as reviewed")).toHaveCount(0);
  const messenger = dialog.getByRole("link", { name: "Open in Messenger" });
  await expect(messenger).toContainText("RDFS Hire Testing");
  await expect(messenger.locator("img")).toHaveAttribute(
    "src",
    "/brand/rdfs.png",
  );
  const gmail = dialog.getByRole("link", {
    name: /Open in Gmail.*Connected Owner.*new@example.org/,
  });
  await expect(gmail).toHaveAttribute(
    "href",
    "https://mail.google.com/mail/?authuser=new%40example.org#all/abcdef0123456789",
  );
  await expect(gmail.locator("img")).toHaveAttribute("src", "/brand/rdfs.png");
  await expect(gmail).toHaveAttribute("target", "_blank");
  await expect
    .poll(() => dialog.evaluate((node) => node.scrollWidth <= node.clientWidth))
    .toBe(true);
  await expect(messenger).toHaveCount(1);
  await expect(messenger).toHaveAttribute(
    "href",
    "/api/recruits?view=messenger&id=one",
  );
  await expect(messenger).toHaveAttribute("target", "_blank");
  await expect(messenger.locator("svg")).toBeVisible();
  await dialog.getByText("Ana Cruz").click();
  await dialog.getByText("Mark as reviewed").click();
  await expect(
    dialog.getByRole("tab", { name: /1 General inquiries/i }),
  ).toBeVisible();
  await expect(messenger).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(menu.locator(badge)).toBeVisible();
  const waiting = page.getByRole("button", { name: "1 waiting for review" });
  await waiting.click();
  await dialog.getByText("Paolo Reyes").click();
  await dialog.getByText("Mark as reviewed").click();
  await expect(dialog.getByText("Reviewed", { exact: true })).toHaveCount(2);
  await expect(page.locator(badge)).toHaveCount(0);
  await dialog.getByRole("button", { name: "Close" }).click();
  const zero = page.getByRole("button", { name: "0 waiting for review" });
  await expect(zero).toBeVisible();
  await menu.click();
  await expect(candidates).toBeVisible();
  await expect(candidates.locator(badge)).toHaveCount(0);
  await candidates.click();
  await zero.click();
  await dialog.getByText("Ana Cruz").click();
  await expect(dialog.getByText("Mark as reviewed")).toHaveCount(0);
  const trash = dialog.getByRole("button", {
    name: "Delete review entry for Ana Cruz",
  });
  await trash.click();
  const confirmation = page.getByRole("dialog", {
    name: "Delete review entry?",
  });
  await confirmation.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog.getByText("Ana Cruz")).toBeVisible();
  expect(items.length).toBe(4);
  await trash.click();
  await confirmation.getByRole("button", { name: "Delete entry" }).click();
  await expect(dialog.getByText("No entries in this category.")).toBeVisible();
  await dialog.getByRole("tab", { name: /general inquiries/i }).click();
  await expect(dialog.getByText("Ana Cruz")).toBeVisible();
  await expect(messenger).toBeVisible();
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
