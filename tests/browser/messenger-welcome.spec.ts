import { expect, test } from "@playwright/test";
test("only signed-in admins can publish a Page welcome from Settings", async ({
  page,
  request,
}) => {
  expect((await request.post("/api/facebook/welcome")).status()).toBe(401);
  expect((await request.get("/api/facebook/welcome")).status()).toBe(401);
  await page.setViewportSize({ width: 375, height: 812 });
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
        facebookConfigured: true,
        settings: { enabled: true, facebook: true, gmail: false },
      },
    }),
  );
  let calls = 0;
  await page.route("**/api/facebook/welcome", (r) => {
    if (r.request().method() === "GET")
      return r.fulfill({
        json: {
          ok: false,
          message: "Greeting confirmed. Unconfirmed questions: General inquiry",
        },
      });
    expect(r.request().method()).toBe("POST");
    calls++;
    return calls === 1
      ? r.fulfill({ status: 502, json: { error: "Meta denied access" } })
      : r.fulfill({
          json: {
            ok: true,
            message: "Meta confirmed the greeting and all three questions.",
          },
        });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Open page menu" }).click();
  await page.getByRole("menuitem", { name: "Settings" }).click();
  const publish = page.getByRole("button", { name: "Publish welcome screen" });
  await expect(publish).toBeVisible();
  await expect(page.getByText("Can I get an insurance quote?")).toBeVisible();
  await page.getByRole("button", { name: "Check status" }).click();
  await expect(page.getByText(/Greeting confirmed/)).toBeVisible();
  expect(calls).toBe(0);
  await publish.click();
  await expect(page.getByText("Meta denied access")).toBeVisible();
  await publish.click();
  await expect(page.getByText(/Meta confirmed/)).toBeVisible();
});
