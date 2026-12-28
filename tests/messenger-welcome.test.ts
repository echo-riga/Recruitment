import { test } from "node:test";
import assert from "node:assert/strict";
import { events } from "../src/lib/facebook";
import { pageIntake } from "../src/lib/facebook-intake";
import {
  checkWelcome,
  publishWelcome,
  verifyPageIdentity,
} from "../src/lib/messenger-profile";
import { welcomeGreeting, starters } from "../src/lib/messenger-welcome";
const welcomeQuestions = starters.facebook;
delete process.env.CLOUDFLARE_API_TOKEN;
process.env.FACEBOOK_PAGE_ID = "123";
process.env.FACEBOOK_PAGE_ACCESS_TOKEN = "test";
test("verify the deployed insurance token separately from the recruitment token", async (t) => {
  process.env.FACEBOOK_INQUIRY_PAGE_ID = "456";
  process.env.FACEBOOK_INQUIRY_PAGE_ACCESS_TOKEN = "insurance-secret";
  let result: object = { id: "456" };
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, "https://graph.facebook.com/v25.0/me?fields=id");
    assert.equal(
      new Headers(init.headers).get("Authorization"),
      "Bearer insurance-secret",
    );
    return Response.json(result);
  });
  assert.equal(await verifyPageIdentity("inquiry"), "456");
  result = { error: { code: 100 } };
  assert.equal(await verifyPageIdentity("inquiry"), undefined);
  result = { id: "123" };
  await assert.rejects(
    verifyPageIdentity("inquiry"),
    /123 instead of Page 456/,
  );
  result = {
    error: { code: 190, error_subcode: 492, message: "insurance-secret" },
  };
  await assert.rejects(verifyPageIdentity("inquiry"), (e: Error) => {
    assert.match(e.message, /456 .*190\/492.*access/);
    assert.doesNotMatch(e.message, /insurance-secret/);
    return true;
  });
  process.env.FACEBOOK_INQUIRY_PAGE_ACCESS_TOKEN = "Bearer insurance-secret";
  await assert.rejects(verifyPageIdentity("inquiry"), /extra formatting/);
});
test("new visitors can tap each starter without a prior message", async () => {
  const replies = [];
  for (const kind of ["facebook", "inquiry"] as const)
    for (const { payload, question } of starters[kind]) {
      const [event] = events(
        {
          object: "page",
          entry: [
            {
              id: "123",
              messaging: [
                {
                  sender: { id: "456" },
                  recipient: { id: "123" },
                  timestamp: Date.now(),
                  postback: { mid: "m", title: question, payload },
                },
              ],
            },
          ],
        },
        "123",
      );
      const result = await pageIntake(
        kind,
        { stage: "menu" },
        {
          text: event.text,
          messenger: true,
        },
      );
      replies.push(result);
    }
  assert.equal(replies[0].state.stage, "consent");
  assert.match(replies[0].reply!.text, /Full name/i);
  assert.equal(replies[2].state.stage, "client");
  assert.match(replies[2].reply!.text, /preferred insurance plan/i);
  assert.ok(replies[1].inquiry);
  assert.match(replies[3].reply!.text, /explore our insurance plans/i);
  assert.ok(replies[4].inquiry);
});
test("publish preserves translations, verifies Meta and avoids repeat writes", async (t) => {
  const translation = { locale: "fr_FR", text: "Bonjour" };
  let profile = { greeting: [translation], ice_breakers: [] };
  const methods: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, opts: RequestInit) => {
    methods.push(opts.method!);
    assert.match(url, /123\/messenger_profile/);
    assert.equal(
      (opts.headers as Record<string, string>).Authorization,
      "Bearer test",
    );
    if (opts.method === "POST") {
      profile = JSON.parse(String(opts.body));
      return Response.json({ result: "success" });
    }
    return Response.json({ data: [profile] });
  });
  await publishWelcome();
  await publishWelcome();
  assert.deepEqual(methods, ["GET", "GET", "POST", "GET", "GET", "GET", "GET"]);
  assert.deepEqual(profile, {
    greeting: [
      { locale: "default", text: welcomeGreeting.facebook },
      translation,
    ],
    ice_breakers: [{ locale: "default", call_to_actions: welcomeQuestions }],
  });
});
test("profile update cannot report success until Meta confirms it", async (t) => {
  const mock = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ data: [] }),
  );
  const status = await publishWelcome();
  assert.equal(status.ok, false);
  assert.match(status.message, /no default greeting/);
  assert.match(status.message, /financial advisor/);
  assert.equal(mock.mock.calls.length, 9);
});
test("permission errors do not expose raw Meta error messages", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json(
      { error: { code: 200, message: "private data" } },
      { status: 403 },
    ),
  );
  await assert.rejects(publishWelcome(), {
    message:
      "Meta denied access. Check the Page token and pages_messaging permission.",
  });
});
test("status checks accept reordered actions but reject incorrect routing", async (t) => {
  const actions = welcomeQuestions.map((q) => ({ ...q })).reverse();
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(init.method, "GET");
    return Response.json({
      data: [
        url.endsWith("fields=greeting")
          ? {
              greeting: [
                { locale: "default", text: welcomeGreeting.facebook + " " },
              ],
            }
          : { ice_breakers: [{ locale: "default", call_to_actions: actions }] },
      ],
    });
  });
  assert.equal((await checkWelcome()).ok, true);
  actions[0].payload = "wrong";
  const status = await checkWelcome();
  assert.equal(status.ok, false);
  assert.match(status.message, /Greeting confirmed.*talk to an advisor/);
});
test("delayed confirmation only writes the missing greeting once", async (t) => {
  let writes = 0,
    reads = 0;
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    if (init.method === "POST") {
      writes++;
      assert.deepEqual(Object.keys(JSON.parse(String(init.body))), [
        "greeting",
      ]);
      return Response.json({ result: "success" });
    }
    if (url.endsWith("fields=greeting"))
      return Response.json({
        data:
          ++reads < 3
            ? []
            : [
                {
                  greeting: [
                    { locale: "default", text: welcomeGreeting.facebook },
                  ],
                },
              ],
      });
    return Response.json({
      data: [
        {
          ice_breakers: [
            { locale: "default", call_to_actions: welcomeQuestions },
          ],
        },
      ],
    });
  });
  assert.equal((await publishWelcome()).questionsOk, true);
  assert.equal(writes, 1);
});
