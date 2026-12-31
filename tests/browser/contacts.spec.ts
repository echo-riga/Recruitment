import { test, expect } from "@playwright/test";
test("Five-page navigation combines all sources in For Review on desktop and mobile", async ({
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
    category: "general",
    notes: "",
    prefill: {
      name: person.name,
      email: person.emails[0],
      phone: person.phones[0],
      address: "",
    },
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
      // Simulate demo sources without a reply destination.
    })),
  ];
  await page.route("**/api/recruits", (r) => {
    expect(r.request().method()).toBe("PATCH");
    const payload = r.request().postDataJSON();
    if (payload.action === "notes") {
      row.notes = payload.notes;
      return r.fulfill({ json: { ok: true } });
    }
    if (payload.action === "client") {
      expect(payload.record.name).toBe(person.name);
      expect(payload.previous).toBe("Check next week");
      expect(payload.record.notes).toBe("Updated reminder");
      expect(payload.record.status).toBe("For Follow-up");
      row.reviewed = true;
      return r.fulfill({ json: { ok: true } });
    }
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
              count: row.reviewed ? 3 : 4,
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
  const drawer = page.getByRole("dialog", { name: "Contact profile" });
  await expect(drawer.getByText(row.message)).toBeVisible();
  await drawer.getByLabel("Staff note").fill("Follow up tomorrow");
  await drawer.getByText("Save note").click();
  await expect(drawer.getByText("Follow up tomorrow")).toBeVisible();
  await drawer.getByText("Review matches").click();
  await drawer.getByText("Gmail").click();
  await drawer.getByText("Confirm merge").click();
  await expect(drawer.getByText("Profiles merged.")).toBeVisible();
  await drawer.getByLabel("Close contact").click();
  await page.getByText("Waiting for review", { exact: true }).click();
  await expect(page.getByText("Status: Waiting")).toBeVisible();
  await expect(page.getByText("Received: Today")).toBeVisible();
  const nav = page.getByRole("navigation");
  const pages = ["Dashboard", "For Review", "Recruits", "Clients", "Settings"];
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
  await expect(page.getByText(/No messages match/)).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  const inbox = page.getByRole("table", { name: "For Review" });
  await expect(
    inbox.getByRole("columnheader", { name: "Source" }),
  ).toBeVisible();
  await expect(inbox.getByText("Website")).toHaveCount(1);
  for (const [label, photo] of [
    ["Gmail", "gmail"],
    ["Facebook Hire Page", "hire"],
    ["Facebook Inquire Page", "inquire"],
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
  await search.clear();
  const mails = inbox;
  await expect(mails.getByRole("row")).toHaveCount(5);
  await mails.getByRole("button", { name: "Edit notes for Alex Cruz" }).click();
  await page.getByLabel("Notes", { exact: true }).fill("Check next week");
  await page.getByRole("button", { name: "Save notes" }).click();
  await expect(mails.getByText("Check next week")).toBeVisible();
  await mails.getByText("Alex Cruz", { exact: true }).click();
  const mailDetails = page.getByRole("dialog", { name: "Mail details" });
  await expect(
    mailDetails.getByText(/Full name|Email notification|Website/),
  ).toHaveCount(0);
  await expect(mailDetails.getByText("View contact")).toHaveCount(0);
  await expect(
    mailDetails.getByRole("link", { name: "Open in Gmail" }),
  ).toHaveAttribute("href", "https://mail.google.com/mail/#inbox");
  await expect(mailDetails.getByText(/No conversation is linked/)).toHaveCount(
    0,
  );
  await expect(
    mailDetails.getByRole("link", { name: "Open in Gmail" }).locator("img"),
  ).toHaveAttribute("src", "/brand/rdfs.png?gmail");
  await mailDetails.getByRole("button", { name: "Add to Clients" }).click();
  const transfer = page.getByRole("dialog", { name: "Add to Clients" });
  await expect(transfer.getByLabel("Email")).toHaveValue(person.emails[0]);
  await expect(transfer.getByLabel("Notes")).toHaveValue("Check next week");
  await transfer.getByLabel("Notes").fill("Updated reminder");
  await transfer.getByRole("combobox", { name: "Status" }).click();
  await page.getByRole("option", { name: "For Follow-up" }).click();
  await expect(transfer).toContainText("Website");
  await expect(transfer.getByRole("combobox", { name: "Source" })).toHaveCount(
    0,
  );
  await transfer.getByRole("button", { name: "Add to Clients" }).click();
  await expect(mails.getByRole("cell", { name: "Reviewed" })).toBeVisible();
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

  await mails.getByText("Alex Cruz", { exact: true }).click();
  await expect(
    mailDetails.getByText(/Full name|Email notification|Website/),
  ).toHaveCount(0);
  await expect(
    mailDetails.getByRole("link", { name: "Open in Gmail" }),
  ).toBeVisible();
  await mailDetails.getByLabel("Close mail").click();
  await inbox.getByText("Mia Santos").click();
  await expect(
    page.getByRole("link", { name: "Open in Gmail" }).locator("img"),
  ).toHaveAttribute("src", "/brand/rdfs.png?gmail");
  await page.getByLabel("Close review").click();
  await inbox.getByText("John Tan").click();
  await expect(
    page.getByRole("link", { name: "Open in Messenger" }),
  ).toHaveAttribute("href", "https://www.messenger.com/");
  const sourceLink = page.getByRole("link", { name: "Open in Messenger" });
  await expect(sourceLink.locator("img")).toHaveAttribute(
    "src",
    "/brand/rdfs.png?hire",
  );
  await page.getByLabel("Close review").click();
  await inbox.getByText("Evan Ramos").click();
  await expect(sourceLink.locator("img")).toHaveAttribute(
    "src",
    "/brand/rdfs.png?inquire",
  );
});
