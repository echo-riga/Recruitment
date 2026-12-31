import { test, expect } from "@playwright/test";
test("For Review handles reviews, links and deletions without a Recruits bell", async ({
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
      prefill: {
        name: "Ana Cruz",
        email: "ana@example.org",
        address: "Pasig",
        phone: "00000000000",
      },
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
                      .filter(
                        (x) =>
                          params.get("tab") === "all" ||
                          x.category === params.get("tab"),
                      )
                      .map((x) => ({
                        ...x,
                        version: x.id,
                        receivedAt: "2026-12-12T09:00:00Z",
                      }))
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
  const nav = page.getByRole("navigation");
  const recruits = nav.getByRole("button", { name: "Recruits" });
  const review = nav.getByRole("button", { name: "For Review" });
  const badge = review.getByRole("status");
  await expect(badge).toHaveText("4");
  await recruits.click();
  await expect(
    page.getByRole("button", { name: /waiting for review/i }),
  ).toHaveCount(0);
  await review.click();
  const dialog = page.getByRole("dialog", { name: "Review details" });
  const open = async (text: string | RegExp) => {
    await page.getByRole("row").filter({ hasText: text }).click();
    await expect(dialog).toBeVisible();
  };
  const mark = async (n: number) => {
    await dialog.getByText("Mark as reviewed").click();
    await expect(dialog).toBeHidden();
    if (n) await expect(badge).toHaveText(String(n));
    else await expect(badge).toHaveCount(0);
  };
  await open("Application in progress");
  await expect(
    dialog.getByText("Still needed: Birth date, Course"),
  ).toBeVisible();
  await expect(dialog.getByText("ana@example.org")).toBeVisible();
  await dialog.getByRole("button", { name: "Add to Recruits" }).click();
  const form = page.getByRole("dialog", { name: "Add to Recruits" });
  await expect(form.getByLabel("Area of residence")).toHaveValue("Pasig");
  await expect(form.getByLabel("First name")).toHaveValue("Ana");
  await expect(form.getByLabel("Last name")).toHaveValue("Cruz");
  await expect(
    form.getByRole("combobox", { name: "Exam result" }),
  ).toBeVisible();
  await expect(form.getByLabel("Degree")).toBeVisible();
  await expect(form.getByLabel("Notes")).toBeVisible();
  await form.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog.getByText("Mark as reviewed")).toBeVisible();
  await mark(3);
  await open(/Ana Cruz.*PRUShield/);
  const messenger = dialog.getByRole("link", {
    name: "Open in Messenger",
    exact: true,
  });
  await expect(messenger).toHaveAttribute(
    "href",
    "/api/recruits?view=messenger&id=quote",
  );
  await expect(dialog.getByText("Complete")).toBeVisible();
  await expect(dialog.getByText("123 Main St, Pasig")).toBeVisible();
  await mark(2);
  await open("Could I ask");
  await expect(messenger.locator("img")).toHaveAttribute(
    "src",
    "/brand/rdfs.png",
  );
  await expect(messenger).toHaveAttribute(
    "href",
    "/api/recruits?view=messenger&id=one",
  );
  await expect(messenger).toHaveAttribute("target", "_blank");
  await expect(messenger.locator("svg")).toBeVisible();
  await mark(1);
  await open("Paolo Reyes");
  const gmail = dialog.getByRole("link", {
    name: "Open in Gmail",
    exact: true,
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
  await mark(0);
  await open("Application in progress");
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
  await expect(
    page.getByRole("row").filter({ hasText: "Application in progress" }),
  ).toHaveCount(0);
  await open("Could I ask");
  await expect(messenger).toBeVisible();
  await page.keyboard.press("Escape");
  await recruits.click();
  await page.getByRole("button", { name: "More actions" }).click();
  await page
    .getByRole("menuitem", { name: "Applications in progress" })
    .click();
  await expect(
    page.getByRole("dialog", { name: "Applications in progress" }),
  ).toBeVisible();
});
