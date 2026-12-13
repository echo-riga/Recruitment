import { test, expect } from "@playwright/test";
import { sampleCandidates } from "../../src/lib/sample";

test("private résumé controls upload, replace and remove a file on tablet", async ({
  page,
  request,
}) => {
  const candidate = sampleCandidates[0];
  const url = "/api/resume?id=" + candidate.id;
  expect((await request.get(url)).status()).toBe(401);
  expect(
    (await request.post(url, { data: { action: "remove" } })).status(),
  ).toBe(401);
  await page.setViewportSize({ width: 768, height: 1024 });
  let extension = "";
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
  await page.route("**/api/data", (route) =>
    route.fulfill({
      json: {
        candidates: [candidate],
        activities: [],
        storageReady: true,
        resumes: { [candidate.id]: extension },
      },
    }),
  );
  let uploaded = false;
  await page.setContent("<h1>Sample résumé</h1><p>Experience and education</p>");
  const pdf = await page.pdf();
  await page.route("**/mock-file", (route) => {
    uploaded = route.request().method() === "PUT";
    return route.fulfill({ status: 200 });
  });
  await page.route("**/api/resume?*", (route) => {
    if (route.request().method() === "GET")
      return route.fulfill({ contentType: "application/pdf", body: pdf });
    const body = route.request().postDataJSON();
    if (body.action === "start")
      return route.fulfill({ json: { url: "/mock-file", ticket: "test" } });
    if (body.action === "finish" && uploaded) extension = body.extension;
    if (body.action === "remove") extension = "";
    return route.fulfill({ json: { ok: true } });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Open page menu" }).click();
  await page.getByRole("menuitem", { name: "Candidates" }).click();
  const open = page.getByRole("button", { name: /résumé for/ });
  await open.click();
  const dialog = page.getByRole("dialog");
  for (const ext of ["pdf", "docx"]) {
    uploaded = false;
    await dialog.getByLabel("Choose résumé file").setInputFiles({
      name: "sample." + ext,
      mimeType: "application/octet-stream",
      buffer: Buffer.from("example"),
    });
    await dialog
      .getByRole("button", {
        name: ext === "pdf" ? "Upload résumé" : "Confirm replacement",
      })
      .click();
    await expect(dialog).toHaveCount(0);
    await open.click();
    await expect(
      dialog.getByRole("link", { name: "Download " + ext.toUpperCase() }),
    ).toHaveAttribute("href", url + "&download=1");
    if (ext === "pdf") {
      await expect(dialog.getByTitle("Résumé preview")).toBeVisible();
      await dialog.getByRole("button", { name: "Close résumé" }).click();
      await page.setViewportSize({ width: 1440, height: 900 });
      await page
        .getByRole("cell", {
          name: candidate.firstName + " " + candidate.lastName,
          exact: true,
        })
        .click();
      await dialog.getByRole("button", { name: "View résumé" }).click();
      await expect(page.getByTitle("Résumé preview")).toBeVisible();
      await page.getByRole("button", { name: "Close résumé" }).click();
      await page
        .getByRole("button", { name: "Close candidate details" })
        .click();
      await page.setViewportSize({ width: 768, height: 1024 });
      await open.click();
    }
  }
  await dialog.getByRole("button", { name: "Remove", exact: true }).click();
  await dialog.getByRole("button", { name: "Remove résumé" }).click();
  await expect(open).toHaveText("Upload");
});
