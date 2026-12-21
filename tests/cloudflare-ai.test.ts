import { test } from "node:test";
import assert from "node:assert/strict";
import { extractWithAI } from "../src/lib/recruitment-ai";
import { respond } from "../src/lib/messenger";
import { respondWithAI } from "../src/lib/facebook";
import { handleIntake } from "../src/lib/recruitment-intake";
import { handleMail } from "../src/lib/gmail";
process.env.CLOUDFLARE_ACCOUNT_ID = "a".repeat(32);
delete process.env.CLOUDFLARE_API_TOKEN;
delete process.env.CLOUDFLARE_MODEL;

test("both channels share Workers AI, with no remote calls for incomplete configuration", async (t) => {
  const env = process.env;
  process.env = { ...env };
  t.after(() => {
    process.env = env;
  });
  const requests: Request[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    requests.push(new Request(url, init));
    return Response.json({
      choices: [{ message: { content: '{"intent":"fa_info"}' } }],
    });
  });
  const text = "Tell me more about the FA career";
  const fb = () => handleIntake(undefined, { messenger: true, text });
  const gmail = () =>
    handleMail(undefined, {
      sender: "test@example.org",
      mid: "one",
      thread: "thread",
      subject: "",
      text,
    });
  await fb();
  process.env.CLOUDFLARE_API_TOKEN = "test-key";
  process.env.CLOUDFLARE_ACCOUNT_ID = "invalid/path";
  await gmail();
  assert.equal(requests.length, 0);
  const account = "a".repeat(32);
  process.env.CLOUDFLARE_ACCOUNT_ID = account;
  assert.match((await gmail()).reply!.text, /A financial advisor helps/);
  process.env.CLOUDFLARE_MODEL = "@cf/test/model";
  assert.match((await fb()).reply!.text, /A financial advisor helps/);
  assert.equal(requests.length, 2);
  for (const [index, request] of requests.entries()) {
    assert.equal(
      request.url,
      `https://api.cloudflare.com/client/v4/accounts/${account}/ai/v1/chat/completions`,
    );
    assert.equal(request.headers.get("Authorization"), "Bearer test-key");
    assert.equal(request.redirect, "error");
    const body = await request.json();
    assert.deepEqual(body.response_format, { type: "json_object" });
    assert.equal(
      body.model,
      index === 0 ? "@cf/openai/gpt-oss-120b" : "@cf/test/model",
    );
  }
});

test("Workers AI extraction validates output and keeps the applicant review step", async (t) => {
  const originalKey = process.env.CLOUDFLARE_API_TOKEN;
  process.env.CLOUDFLARE_API_TOKEN = "test-key";
  t.after(() => {
    if (originalKey === undefined) delete process.env.CLOUDFLARE_API_TOKEN;
    else process.env.CLOUDFLARE_API_TOKEN = originalKey;
  });
  t.mock.method(
    globalThis,
    "fetch",
    async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      assert.match(body.messages[1].content, /taga Pasig/);
      return Response.json({
        choices: [
          {
            message: {
              content: JSON.stringify({
                firstName: "Ana",
                lastName: "Cruz",
                residence: "Pasig",
              }),
            },
          },
        ],
      });
    },
  );
  const details = await extractWithAI(
    "Ako si Ana Cruz, taga Pasig",
    "firstName",
  );
  const step = respond(
    { stage: "intake", consentAt: "now", aiConsent: true },
    "Ako si Ana Cruz, taga Pasig",
    undefined,
    details,
  );
  assert.equal(step.state.draft?.residence, "Pasig");
  assert.equal(step.candidate, undefined);
  assert.equal(respond(step.state, "Review my details").state.stage, "review");
});

test("a corrected full name completes a spaced form without an AI confirmation loop", async (t) => {
  const fetchMock = t.mock.method(globalThis, "fetch", async () => {
    throw new Error("No AI turn expected");
  });
  const start = respond({ stage: "consent" }, "Yes");
  const partial = await respondWithAI(
    start.state,
    "Mrk\n02/ 02/ 2005\npasig\ncainta\nbsit\n0923 231 1231\njohn@example.org",
  );
  assert.equal(partial.state.asked, "firstName");
  assert.match(partial.reply!.text, /first and last name/);
  assert.equal(partial.state.draft?.firstName, "Mrk");
  const corrected = await respondWithAI(partial.state, "Mark Riga");
  assert.equal(corrected.state.stage, "review");
  assert.doesNotMatch(corrected.reply!.text, /Mrk/);
  const saved = await respondWithAI(corrected.state, "Save my details");
  assert.equal(saved.candidate?.firstName, "Mark");
  assert.equal(saved.candidate?.lastName, "Riga");
  assert.equal(saved.candidate?.birthDate, "2005-02-02");
  assert.equal(saved.candidate?.residence, "Pasig");
  assert.equal(saved.candidate?.employment, "Cainta");
  assert.equal(saved.candidate?.degree, "BSIT");
  assert.equal(saved.candidate?.phone, "09232311231");
  assert.equal(saved.candidate?.email, "john@example.org");
  assert.equal(saved.candidate?.notes, "");
  const repeat = await respondWithAI(saved.state, "I confirm", saved.candidate);
  assert.equal(repeat.candidate, undefined);
  const incomplete = await respondWithAI(partial.state, "Save my details");
  assert.equal(incomplete.state.asked, "firstName");
  const name = await respondWithAI(
    { ...partial.state, draft: { firstName: "Mrk" } },
    "Mark Riga",
  );
  assert.equal(name.state.asked, "birthDate");
  const review = await respondWithAI(name.state, "Save my details");
  assert.equal(review.state.stage, "review");
  assert.equal(review.candidate, undefined);
  assert.equal(
    (await respondWithAI(review.state, "I confirm")).candidate?.firstName,
    "Mark",
  );
  assert.equal(fetchMock.mock.calls.length, 0);
});

test("Workers AI guides intake while confirmation and handoff remain controlled by the app", async (t) => {
  const originalKey = process.env.CLOUDFLARE_API_TOKEN;
  process.env.CLOUDFLARE_API_TOKEN = "test-key";
  t.after(() => {
    if (originalKey === undefined) delete process.env.CLOUDFLARE_API_TOKEN;
    else process.env.CLOUDFLARE_API_TOKEN = originalKey;
  });
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls++;
    return Response.json({
      choices: [
        {
          message: {
            content: JSON.stringify({
              reply: "Nice to meet you, Ana! Where do you live?",
              details: { firstName: "Ana", lastName: "Cruz" },
              nextField: "residence",
            }),
          },
        },
      ],
    });
  });
  const initial = {
    stage: "intake" as const,
    consentAt: "now",
    aiConsent: true,
    asked: "firstName" as const,
    draft: {},
  };
  const complete = await respondWithAI(
    initial,
    "Ana Cruz\n02/01/2005\nCainta\nOrtigas\nBSIT\n09171234567\nana@example.org",
  );
  assert.equal(complete.state.stage, "review");
  const invalid = await respondWithAI(
    initial,
    'Ana Cruz\n02/01/2005\nCainta\nOrtigas\nBSIT\n0947123456\nana"gmail.com',
  );
  assert.match(invalid.reply!.text, /10 digits.*11 digits/);
  const corrected = await respondWithAI(invalid.state, "09171234567");
  assert.match(corrected.reply!.text, /missing the @ symbol/);
  assert.equal(calls, 0);
  const step = await respondWithAI(initial, "I'm Ana Cruz");
  assert.equal(step.state.asked, "residence");
  assert.match(step.reply!.text, /Where do you live/);
  assert.equal(step.candidate, undefined);
  assert.equal(step.state.aiHistory?.length, 1);
  const review = await respondWithAI(step.state, "Review my details");
  assert.equal(review.state.stage, "review");
  assert.equal(review.candidate, undefined);
  assert.equal(
    (await respondWithAI(review.state, "Yes, save it")).candidate?.firstName,
    "Ana",
  );
  assert.equal(
    (await respondWithAI(step.state, "Talk to an advisor")).state.stage,
    "paused",
  );
  assert.equal(calls, 1);
});

test("Workers AI cannot send messages before consent and failures fall back", async (t) => {
  const originalKey = process.env.CLOUDFLARE_API_TOKEN;
  process.env.CLOUDFLARE_API_TOKEN = "test-key";
  t.after(() => {
    if (originalKey === undefined) delete process.env.CLOUDFLARE_API_TOKEN;
    else process.env.CLOUDFLARE_API_TOKEN = originalKey;
  });
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls++;
    return new Response(null, { status: 429 });
  });
  await respondWithAI({ stage: "consent" }, "Ana Cruz");
  assert.equal(calls, 0);
  const fallback = await respondWithAI(
    { stage: "intake", consentAt: "now", aiConsent: true, asked: "firstName" },
    "Ana Cruz",
  );
  assert.equal(calls, 1);
  assert.equal(fallback.state.draft?.firstName, "Ana");
});

test("invalid Workers AI output falls back without exposing response content", async (t) => {
  const originalKey = process.env.CLOUDFLARE_API_TOKEN;
  process.env.CLOUDFLARE_API_TOKEN = "test-key";
  t.after(() => {
    if (originalKey === undefined) delete process.env.CLOUDFLARE_API_TOKEN;
    else process.env.CLOUDFLARE_API_TOKEN = originalKey;
  });
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      choices: [{ message: { content: '{"birthDate":"2099-01-01"}' } }],
    }),
  );
  assert.equal(await extractWithAI("test"), undefined);
});
