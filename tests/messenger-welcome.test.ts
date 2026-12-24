import { test } from "node:test";
import assert from "node:assert/strict";
import { events } from "../src/lib/facebook";
import { handleIntake } from "../src/lib/recruitment-intake";
import { checkWelcome, publishWelcome } from "../src/lib/messenger-profile";
import {
  welcomeGreeting,
  welcomeQuestions,
} from "../src/lib/messenger-welcome";
delete process.env.CLOUDFLARE_API_TOKEN;
process.env.FACEBOOK_PAGE_ID = "123";
process.env.FACEBOOK_PAGE_ACCESS_TOKEN = "test";
test("new visitors can tap each starter without a prior message", async () => {
  const replies = [];
  for (const { payload, question } of welcomeQuestions) {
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
    const result = await handleIntake(undefined, {
      text: event.text,
      messenger: true,
    });
    replies.push(result);
  }
  assert.match(replies[0].reply!.text, /financial advisor helps/i);
  assert.equal(replies[0].reply!.options?.[0], "How to apply for FA");
  assert.equal(replies[1].state.stage, "client");
  assert.match(replies[1].reply!.text, /which plan/i);
  assert.ok(replies[2].inquiry);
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
    greeting: [{ locale: "default", text: welcomeGreeting }, translation],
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
  assert.match(status.message, /insurance quote/);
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
          ? { greeting: [{ locale: "default", text: welcomeGreeting + " " }] }
          : { ice_breakers: [{ locale: "default", call_to_actions: actions }] },
      ],
    });
  });
  assert.equal((await checkWelcome()).ok, true);
  actions[0].payload = "wrong";
  const status = await checkWelcome();
  assert.equal(status.ok, false);
  assert.match(status.message, /Greeting confirmed.*general inquiry/);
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
            : [{ greeting: [{ locale: "default", text: welcomeGreeting }] }],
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
  assert.equal((await publishWelcome()).ok, true);
  assert.equal(writes, 1);
});
