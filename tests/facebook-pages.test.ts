import { test } from "node:test";
import assert from "node:assert/strict";
import { pageIntake, startsMessengerSession } from "../src/lib/facebook-intake";
import { events, send } from "../src/lib/facebook";
import { threadPage, pageCredentials } from "../src/lib/facebook-pages";
import { automationSchema } from "../src/lib/agency";
import { publishWelcome } from "../src/lib/messenger-profile";
import {
  introduction,
  starters,
  welcomeGreeting,
} from "../src/lib/messenger-welcome";
import { messengerDestination } from "../src/lib/facebook-profile";
import type { Thread } from "../src/lib/messenger";
delete process.env.CLOUDFLARE_API_TOKEN;
Object.assign(process.env, {
  FACEBOOK_PAGE_ID: "111",
  FACEBOOK_PAGE_ACCESS_TOKEN: "first",
  FACEBOOK_INQUIRY_PAGE_ID: "222",
  FACEBOOK_INQUIRY_PAGE_ACCESS_TOKEN: "second",
});
const chat = (
  kind: "facebook" | "inquiry",
  text: string,
  state: Thread = { stage: "menu" },
) => pageIntake(kind, state, { text });
test("only welcome postbacks restart introductions within 24 hours", async () => {
  for (const kind of ["facebook", "inquiry"] as const) {
    const id = kind === "facebook" ? "111" : "222";
    const base = {
      timestamp: Date.now(),
      sender: { id: "42" },
      recipient: { id },
    };
    for (const { payload } of starters[kind]) {
      const incoming = events(
        {
          object: "page",
          entry: [
            {
              id,
              messaging: [
                { ...base, postback: { mid: "ice", payload } },
                {
                  ...base,
                  message: { mid: "quick", quick_reply: { payload } },
                },
                { ...base, message: { mid: "text", text: payload } },
              ],
            },
          ],
        },
        id,
      );
      const state: Thread = { stage: "menu", introduced: true };
      const previous = new Date(base.timestamp - 1000);
      assert.deepEqual(
        incoming.map((event) =>
          startsMessengerSession(kind, state, event, previous),
        ),
        [true, false, false],
      );
      assert.equal(
        startsMessengerSession(
          kind,
          { stage: "paused" },
          incoming[0],
          previous,
        ),
        false,
      );
    }
  }
});
test("24 hours of inactivity renews greetings and new inquiries but not follow-ups", () => {
  const previous = new Date(0);
  const renew = (
    text: string,
    state: Thread = { stage: "menu" },
    elapsed = 86400000,
  ) =>
    startsMessengerSession(
      "inquiry",
      state,
      { text, manual: false, receivedAt: new Date(elapsed) },
      previous,
    );
  assert.equal(renew("Hi", undefined, 86399999), false);
  assert.equal(renew("Hi"), true);
  assert.equal(renew("Kumusta po!"), true);
  assert.equal(renew("What insurance plans do you offer?"), true);
  assert.equal(renew("PRUShield", { stage: "client", planDraft: {} }), false);
  assert.equal(
    renew("Yes", { stage: "client", clientPlan: "PRUShield" }),
    false,
  );
  assert.equal(renew("Full name: Alex Cruz", { stage: "consent" }), false);
  assert.equal(renew("How much is that plan?"), false);
  assert.equal(renew("Menu"), false);
});
test("every entry path introduces the Page once, even when skipping the menu", async () => {
  for (const kind of ["facebook", "inquiry"] as const) {
    for (const text of [
      ...starters[kind].flatMap((item, index) => [
        item.payload,
        item.question,
        String(index + 1),
      ]),
      "Hi",
      "Menu",
      "Apply",
      "Do you have PRUShield?",
    ]) {
      const first = await chat(kind, text);
      assert.ok(first.reply);
      assert.ok(
        first.reply.text.startsWith(introduction[kind]),
        kind + ": " + text,
      );
      assert.equal(first.reply.text.split(introduction[kind]).length, 2);
      const menu = await chat(kind, "Menu", first.state);
      assert.ok(menu.reply);
      assert.doesNotMatch(menu.reply.text, /your trusted|RDFS/i);
      const next = await chat(kind, starters[kind][0].payload, menu.state);
      assert.doesNotMatch(next.reply!.text, /your trusted|RDFS/i);
      const restart = await chat(kind, "Start over", next.state);
      assert.doesNotMatch(restart.reply!.text, /your trusted|RDFS/i);
    }
    const silent = await chat(kind, "Stop");
    assert.equal(silent.reply, undefined);
    const resumed = await chat(kind, "Menu", silent.state);
    assert.ok(resumed.reply?.text.startsWith(introduction[kind]));
  }
});
test("Hire offers two actions and Inquire offers three, with advisor handoff last", async () => {
  for (const kind of ["facebook", "inquiry"] as const) {
    const greeting = await chat(kind, "hi");
    assert.doesNotMatch(
      greeting.reply!.text,
      /RDFS|\p{Extended_Pictographic}/iu,
    );
    assert.match(
      greeting.reply!.text,
      kind === "facebook"
        ? /^Hi! This is your trusted career partner\./
        : /^Hi! This is your trusted financial advisor\./,
    );
    assert.ok(greeting.reply!.text.startsWith(welcomeGreeting[kind]));
    assert.deepEqual(
      greeting.reply?.options,
      kind === "facebook"
        ? ["Apply as an FA", "Talk to an advisor"]
        : ["Get a plan", "Inquire about plans", "Talk to an advisor"],
    );
    for (const option of greeting.reply!.options!)
      assert.ok(option.length <= 20);
    assert.equal(
      (await chat(kind, kind === "facebook" ? "2" : "3")).inquiry,
      true,
    );
    assert.ok((await chat(kind, "I want to talk to an advisor")).inquiry);
    assert.equal(
      (await chat(kind, "Talk to an advisor", { stage: "paused" })).reply,
      undefined,
    );
  }
  assert.equal((await chat("inquiry", "1")).state.stage, "client");
  assert.equal((await chat("facebook", "Apply")).state.stage, "consent");
  assert.equal(
    automationSchema.parse({ facebook: true, gmail: true, enabled: true })
      .inquiry,
    false,
  );
});
test("typed starters, quick replies and numbered choices start the same intake", async () => {
  for (const text of [
    "1",
    starters.facebook[0].question,
    starters.facebook[0].payload,
  ]) {
    const form = await chat("facebook", text);
    assert.equal(form.state.stage, "consent");
    assert.match(
      form.reply!.text,
      /Full name[\s\S]*Birth date[\s\S]*Mobile number/i,
    );
  }
  for (const text of [
    "1",
    starters.inquiry[0].question,
    starters.inquiry[0].payload,
  ]) {
    const start = await chat("inquiry", text);
    assert.match(start.reply!.text, /to help you get started/i);
    assert.equal(start.reply!.options, undefined);
    assert.doesNotMatch(start.reply!.text, /\p{Extended_Pictographic}/u);
    assert.match(
      start.reply!.text,
      /Preferred insurance plan[\s\S]*Full name[\s\S]*Phone number[\s\S]*Email address[\s\S]*Address/,
    );
    const plan = await chat("inquiry", "PRUShield", start.state);
    assert.equal(plan.quoteUpdate, undefined);
    const confirmed = await chat("inquiry", "Yes", plan.state);
    assert.ok(confirmed.quoteUpdate);
    assert.match(
      confirmed.reply!.text,
      /Full name[\s\S]*Phone number[\s\S]*Email[\s\S]*Address/,
    );
  }
});
test("exploring insurance plans does not open a contact form or notify an advisor", async () => {
  for (const text of [
    "2",
    starters.inquiry[1].question,
    starters.inquiry[1].payload,
  ]) {
    const start = await chat("inquiry", text);
    assert.match(start.reply!.text, /Benefits and coverage/);
    assert.doesNotMatch(start.reply!.text, /Full name|Phone number/);
    assert.equal(start.state.planDraft, undefined);
    assert.equal(start.inquiry, undefined);
    const list = await chat("inquiry", "View plans", start.state);
    assert.match(list.reply!.text, /PRULifetime Income/);
    const details = await chat("inquiry", "PRUShield", start.state);
    assert.match(details.reply!.text, /PRUShield/);
    assert.equal(details.quoteUpdate, undefined);
    assert.ok(
      (await chat("inquiry", "Get a plan", start.state)).state.planDraft,
    );
  }
});
test("plan form keeps contact details separate until confirmation", async () => {
  const start = await chat("inquiry", "Get a plan");
  for (const input of [
    "PRUShield\nAlex Cruz\n09123456789\nalex@example.org\nPasig",
    "Preferred insurance plan: PRUShield\nFull name: Alex Cruz\nPhone number: 09123456789\nEmail address: alex@example.org\nAddress: Pasig",
    "Plan name: PRUShield\nFull name: Alex Cruz\nPhone number: 09123456789\nEmail: alex@example.org\nAddress: Pasig",
  ]) {
    const draft = await chat("inquiry", input, start.state);
    assert.equal(draft.quoteUpdate, undefined);
    assert.match(draft.reply!.text, /PRUShield/);
    assert.doesNotMatch(draft.reply!.text, /Alex|0912|Email|Pasig/);
    const sent = await chat("inquiry", "Yes, send it", draft.state);
    assert.deepEqual(sent.quoteUpdate?.details, {
      name: "Alex Cruz",
      phone: "09123456789",
      email: "alex@example.org",
      address: "Pasig",
    });
    assert.equal(sent.quoteUpdate?.question, "PRUShield");
    assert.equal(sent.state.quoteContact, undefined);
    assert.equal(sent.state.planDraft, undefined);
    assert.equal(
      (await chat("inquiry", "No thanks", draft.state)).state.planDraft,
      undefined,
    );
  }
  const partial = await chat(
    "inquiry",
    "Plan: PRUShield\nFull name: Alex Cruz",
    start.state,
  );
  const sent = await chat("inquiry", "Yes", partial.state);
  assert.doesNotMatch(sent.reply!.text, /Full name/);
  assert.match(sent.reply!.text, /Phone number/);
  const extra = await chat("inquiry", "09123456789", sent.state);
  assert.equal(extra.quoteUpdate?.details.name, "Alex Cruz");
  assert.equal(extra.quoteUpdate?.id, sent.quoteUpdate?.id);
  for (const input of [
    "View plans",
    "I'm not sure",
    "Explain the available plans",
    "Walk me through the options",
  ]) {
    const help = await chat("inquiry", input, start.state);
    assert.match(help.reply!.text, /PRULifetime Income/);
    assert.equal(help.quoteUpdate, undefined);
  }
});
test("wrong Page safely redirects, including attachments, typed messages and previous buttons", async () => {
  for (const text of [
    "I want a quote",
    "Do you have PRUShield?",
    "View plans",
    starters.inquiry[0].question,
  ]) {
    const result = await chat("facebook", text);
    assert.match(result.reply!.text, /m.me\/222/);
    assert.equal(result.quoteUpdate, undefined);
  }
  for (const text of [
    "Apply",
    "How to apply for FA",
    starters.facebook[0].question,
    "How do I become a financial advisor?",
  ]) {
    const result = await chat("inquiry", text);
    assert.match(result.reply!.text, /m.me\/111/);
    assert.equal(result.candidate, undefined);
  }
  const result = await pageIntake(
    "inquiry",
    { stage: "menu" },
    {
      text: "",
      uploadCv: async () => {
        throw Error("unexpected CV");
      },
    },
  );
  assert.match(result.reply!.text, /m.me\/111/);
  const plan = await chat("inquiry", "Do you have PRUShield?");
  const quote = await chat("inquiry", "Yes", plan.state);
  assert.ok(quote.quoteUpdate);
  assert.ok((await chat("inquiry", "Talk to an advisor", quote.state)).inquiry);
});
test("mixed webhooks and replies use each Page token even with identical sender IDs", async (t) => {
  const incoming = events(
    {
      object: "page",
      entry: ["111", "222", "333"].map((id) => ({
        id,
        messaging: [
          {
            timestamp: Date.now(),
            recipient: { id },
            sender: { id: "42" },
            message: { mid: "test", text: "hi" },
          },
        ],
      })),
    },
    ["111", "222"],
  );
  assert.deepEqual(
    incoming.map((e) => e.id),
    ["111:42", "222:42"],
  );
  assert.equal(threadPage("333:42"), undefined);
  const calls: string[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (url: string | URL, init: RequestInit) => {
      const id = String(url).includes("/222/") ? "222" : "111";
      calls.push(
        id + " " + (init.headers as Record<string, string>).Authorization,
      );
      return Response.json({ data: [] });
    },
  );
  for (const event of incoming)
    await send(event.sender, { text: "Test" }, threadPage(event.id)!);
  assert.match(await messengerDestination("42", "inquiry"), /asset_id=222/);
  assert.deepEqual(calls, [
    "111 Bearer first",
    "222 Bearer second",
    "222 Bearer second",
  ]);
});
test("publishing plans only touches the plans Page and rejects duplicate credentials", async (t) => {
  let actions: typeof starters.inquiry = [];
  let greeting = welcomeGreeting.facebook;
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.match(url, /222\/messenger_profile/);
    assert.equal(
      (init.headers as Record<string, string>).Authorization,
      "Bearer second",
    );
    if (init.method === "POST") {
      const body = JSON.parse(String(init.body));
      actions = body.ice_breakers[0].call_to_actions;
      greeting = body.greeting[0].text;
      return Response.json({ result: "success" });
    }
    return Response.json({
      data: [
        {
          greeting: [{ locale: "default", text: greeting }],
          ice_breakers: [{ locale: "default", call_to_actions: actions }],
        },
      ],
    });
  });
  assert.ok((await publishWelcome("inquiry")).ok);
  assert.deepEqual(actions, starters.inquiry);
  assert.equal(greeting, welcomeGreeting.inquiry);
  process.env.FACEBOOK_INQUIRY_PAGE_ID = "111";
  assert.equal(pageCredentials("inquiry"), undefined);
  assert.equal(threadPage("111:42"), "facebook");
});
