import { test, expect } from "@playwright/test";
test("Inbox, profiles and contact directory are connected", async ({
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
    id: "a",
    version: "v1",
    message: "I have a question about a plan.",
    name: person.name,
    receivedAt: person.first,
    fields: [["Email", person.emails[0]]],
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
  await page.route("**/api/recruits?*", (r) => {
    const p = new URL(r.request().url()).searchParams;
    return r.fulfill({
      json:
        p.get("view") === "mailbox"
          ? null
          : {
              count: 1,
              unseen: true,
              counts: { candidate: 0, general: 0, client: 1 },
              items: p.get("source") === "gmail" ? [] : [row],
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
        : p.has("view")
          ? {
              monthly: 3,
              potential: 1,
              converted: 1,
              sources: { website: 2, gmail: 1, facebook: 2, directory: 0 },
            }
          : { items: [person], total: 1 },
    });
  });
  await page.setViewportSize({ width: 1366, height: 840 });
  await page.goto("/");
  await expect(page.getByText("Contacts by original source")).toBeVisible();
  await page.getByRole("navigation").getByText("Inbox").click();
  await expect(page.getByRole("tab")).toHaveCount(4);
  await page.getByRole("combobox", { name: "Source" }).click();
  await page.getByRole("option", { name: "Gmail" }).click();
  await expect(page.getByText(/No inquiries match/)).toBeVisible();
  await page.getByRole("combobox", { name: "Source" }).click();
  await page.getByRole("option", { name: "Website" }).click();
  await page.getByText("Alex Cruz").click();
  await page.getByText("View contact").click();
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
  await page.getByRole("navigation").getByText("Contacts").click();
  await expect(page.getByText("Alex Cruz")).toBeVisible();
  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByText("Alex Cruz").click();
  await expect(drawer.getByText("Follow up tomorrow")).toBeVisible();
  expect(await drawer.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(
    true,
  );
});
