import { test, expect } from "@playwright/test";
test("Six-page navigation separates portfolio Mails from For Review on desktop and mobile", async ({
  page,
}) => {
  const person = {
    id: "p1",
    name: "Alex Cruz",
    emails: ["alex@example.org"],
    phones: ["09171234567"],
    roles: ["lead"],
    source: "website",
    first: "2026-12-01",
    last: "2026-12-15",
    matches: 1,
    record: "a",
  };
  const other = { ...person, id: "p2", source: "gmail", record: "b" };
  const row = {
    category: "client",
    channel: "website",
    subject: "Call request",
    sender: person.emails[0],
    id: "a",
    version: "v1",
    message: "I have a question about a plan.",
    name: person.name,
    receivedAt: person.first,
    fields: [["Phone number", person.phones[0]]],
    reviewed: false,
  };
  await page.route("**/api/session", (r) =>
    r.fulfill({
      json: { mode: "live", authenticated: true, configured: true },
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
  const rows = [
    row,
    {
      ...row,
      id: "b",
      category: "general",
      channel: "gmail",
      name: "Mia Santos",
      subject: "Meeting times",
      photo: "/brand/rdfs.png?sender",
    },
    ...["facebook", "inquiry"].map((pageKind, i) => ({
      ...row,
      id: "fb" + i,
      category: "general",
      channel: "facebook",
      pageKind,
      name: i ? "Evan Ramos" : "John Tan",
      photo: "/brand/rdfs.png?sender",
      destination: {
        name: pageKind,
        photo: "/brand/rdfs.png?" + pageKind,
        href: "https://example.org/",
      },
    })),
  ];
  await page.route("**/api/recruits", (r) => {
    expect(r.request().method()).toBe("PATCH");
    expect(r.request().postDataJSON()).toEqual({
      id: "a",
      version: "v1",
      action: "reviewed",
    });
    row.reviewed = true;
    return r.fulfill({ json: { ok: true } });
  });
  await page.route("**/api/recruits?*", (r) => {
    const p = new URL(r.request().url()).searchParams;
    const items = rows.filter(
      (item) =>
        (p.get("folder") === "mails") === (item.channel === "website") &&
        (p.get("tab") === "all" || p.get("tab") === item.category) &&
        (!p.has("source") || p.get("source") === item.channel) &&
        (!p.has("q") || item.name.includes(p.get("q")!)),
    );
    return r.fulfill({
      json:
        p.get("view") === "mailbox"
          ? {
              email: "office@example.org",
              name: "Office",
              photo: "/brand/rdfs.png?gmail",
            }
          : {
              count: 3,
              mailCount: row.reviewed ? 0 : 1,
              unseen: true,
              counts: { candidate: 0, general: 0, client: 1 },
              items,
              total: items.length,
            },
    });
  });
  const timeline = [
    {
      id: "event",
      channel: "website",
      title: "Plan inquiry",
      at: person.first,
      body: row.message,
    },
  ];
  await page.route("**/api/contacts*", (r) => {
    const p = new URL(r.request().url()).searchParams;
    if (r.request().method() === "POST") {
      const data = r.request().postDataJSON();
      if (data.action === "note")
        timeline.push({
          id: "note",
          title: "Staff note",
          channel: "",
          body: data.body,
          at: person.last,
        });
      if (data.action === "merge") person.matches = 0;
      if (data.action === "client") person.roles = ["client"];
      return r.fulfill({ json: { ok: true } });
    }
    return r.fulfill({
      json: p.has("record")
        ? { person, timeline, suggestions: person.matches ? [other] : [] }
        : p.get("view") === "avatars"
          ? {
              hire: { name: "Hire", photo: "/brand/rdfs.png?hire" },
              inquire: { name: "Inquire", photo: "/brand/rdfs.png?inquire" },
            }
          : p.has("view")
            ? {
                mail: {
                  total: 1,
                  monthly: 1,
                  waiting: row.reviewed ? 0 : 1,
                  reviewed: row.reviewed ? 1 : 0,
                },
                sources: {
                  website: 1,
                  gmail: 1,
                  hire: 1,
                  inquire: 1,
                  directory: 0,
                },
              }
            : { items: [person], total: 1 },
    });
  });
  await page.setViewportSize({ width: 1366, height: 840 });
  await page.goto("/");
  await expect(page.getByText("Contacts by original source")).toBeVisible();
  const chart = page
    .locator("section")
    .filter({ hasText: "Contacts by original source" });
  for (const key of ["hire", "inquire", "gmail"])
    await expect(
      chart.locator('img[src="/brand/rdfs.png?' + key + '"]'),
    ).toBeVisible();
  await chart.scrollIntoViewIfNeeded();
  await expect(
    chart.getByText("Website").locator("..").locator("svg"),
  ).toBeVisible();
  await page.getByRole("combobox", { name: "Date range" }).click();
  await page.getByRole("option", { name: "Today", exact: true }).click();
  await chart.getByText("Website").click();
  await page.getByText("Alex Cruz").click();
  await page.getByLabel("Close contact").click();
  await page.getByText("Waiting for review", { exact: true }).click();
  await expect(page.getByText("Status: Waiting")).toBeVisible();
  await expect(page.getByText("Received: Today")).toBeVisible();
  const nav = page.getByRole("navigation");
  const pages = [
    "Dashboard",
    "For Review",
    "Recruits",
    "Clients",
    "Mails",
    "Settings",
  ];
  await expect(nav.getByRole("button")).toHaveCount(pages.length);
  for (const name of pages)
    await expect(nav.getByRole("button", { name, exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Open page menu" }),
  ).toHaveCount(0);
  await nav.getByRole("button", { name: "For Review" }).click();
  await expect(page.getByRole("tab")).toHaveCount(0);

  await page.getByRole("button", { name: /^Filters/ }).click();
  await page.getByRole("combobox", { name: "Category" }).click();
  await page.getByRole("option", { name: "Clients" }).click();
  await page.getByRole("combobox", { name: "Source" }).click();
  await page.getByRole("option", { name: "Gmail" }).click();
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(page.getByText(/No inquiries match/)).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  const inbox = page.getByRole("table", { name: "For Review" });
  await expect(
    inbox.getByRole("columnheader", { name: "Source" }),
  ).toBeVisible();
  await expect(inbox.getByText("Website")).toHaveCount(0);
  for (const [label, photo] of [
    ["Gmail", "gmail"],
    ["Facebook Hire Page", "facebook"],
    ["Facebook Inquire Page", "inquiry"],
  ]) {
    await expect(
      inbox.getByRole("img", { name: label }).locator("img"),
    ).toHaveAttribute("src", "/brand/rdfs.png?" + photo);
  }
  const search = page.getByRole("textbox", { name: "Search for review" });
  await expect(
    inbox.getByText(/General inquiry|Potential client|Candidate/),
  ).toHaveCount(0);
  await search.fill("Mia");
  await expect(inbox.getByRole("row")).toHaveCount(2);
  await expect(
    inbox.getByRole("cell", { name: /Meeting times/ }),
  ).toBeVisible();
  await search.clear();
  await nav.getByRole("button", { name: "Mails" }).click();
  const mails = page.getByRole("table", { name: "Mails" });
  await expect(mails.getByRole("columnheader")).toHaveText([
    "Subject",
    "Email",
    "Message",
    "Received",
    "Status",
  ]);
  await expect(
    mails.getByRole("cell", { name: person.emails[0] }),
  ).toBeVisible();
  await expect(mails.getByText("Website")).toHaveCount(0);
  await expect(mails.getByRole("row")).toHaveCount(2);
  await mails.getByText("Call request").click();
  const mailDetails = page.getByRole("dialog", { name: "Mail details" });
  await expect(
    mailDetails.getByText(/Full name|Email notification|Website/),
  ).toHaveCount(0);
  await mailDetails.getByText("View contact").click();
  const drawer = page.getByRole("dialog", { name: "Contact profile" });
  await expect(drawer.getByText(row.message)).toBeVisible();
  await drawer.getByLabel("Staff note").fill("Follow up tomorrow");
  await drawer.getByText("Save note").click();
  await expect(drawer.getByText("Follow up tomorrow")).toBeVisible();
  await drawer.getByText("Review matches").click();
  await drawer.getByText("Gmail").click();
  await drawer.getByText("Confirm merge").click();
  await expect(drawer.getByText("Profiles merged.")).toBeVisible();
  await drawer.getByText("Add as client").click();
  await drawer.getByText("Save client").click();
  await expect(drawer.getByText("Added to Clients.")).toBeVisible();
  await drawer.getByLabel("Close contact").click();
  await page.getByRole("button", { name: "Close mail" }).click();
  await mails.getByText("Call request").press("Enter");
  await page.getByRole("button", { name: "Mark as reviewed" }).click();
  await expect(mails.getByRole("cell", { name: "Reviewed" })).toBeVisible();
  await expect(
    nav.getByRole("button", { name: "Mails" }).getByRole("status"),
  ).toHaveCount(0);
  await expect(
    nav.getByRole("button", { name: "For Review" }).getByRole("status"),
  ).toHaveText("3");
  await page.setViewportSize({ width: 375, height: 812 });
  for (const name of pages)
    await expect(
      nav.getByRole("button", { name, exact: true }),
    ).toBeInViewport();
  await nav.getByRole("button", { name: "Dashboard" }).click();
  await page.getByText("Total clients").click();
  await expect(
    page.getByRole("heading", { name: "Clients", exact: true }),
  ).toBeVisible();
  await nav.getByRole("button", { name: "For Review" }).click();
  await expect(
    inbox.getByRole("img", { name: "Facebook Inquire Page" }),
  ).toBeVisible();
  await nav.getByRole("button", { name: "Mails" }).click();
  await mails.getByText("Call request").click();
  await expect(
    mailDetails.getByText(/Full name|Email notification|Website/),
  ).toHaveCount(0);
  await mailDetails.getByText("View contact").click();
  await expect(drawer.getByText("Follow up tomorrow")).toBeVisible();
  expect(await drawer.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(
    true,
  );
});
