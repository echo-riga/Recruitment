import { test } from "node:test";
import assert from "node:assert/strict";
import { extractWithGroq } from "../src/lib/groq";
import { respond } from "../src/lib/messenger";
import { respondWithGroq } from "../src/lib/facebook";

test("Groq extraction validates output and keeps the applicant review step", async (t) => {
  const originalKey = process.env.GROQ_API_KEY;
  process.env.GROQ_API_KEY = "test-key";
  t.after(() => {
    if (originalKey === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = originalKey;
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
  const details = await extractWithGroq(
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
  const partial = await respondWithGroq(
    start.state,
    "Mrk\n02/ 02/ 2005\npasig\ncainta\nbsit\n0923 231 1231\njohn@example.org",
  );
  assert.equal(partial.state.asked, "firstName");
  assert.match(partial.reply!.text, /first and last name/);
  assert.equal(partial.state.draft?.firstName, "Mrk");
  const corrected = await respondWithGroq(partial.state, "Mark Riga");
  assert.equal(corrected.state.stage, "review");
  assert.doesNotMatch(corrected.reply!.text, /Mrk/);
  const saved = await respondWithGroq(corrected.state, "Save my details");
  assert.equal(saved.candidate?.firstName, "Mark");
  assert.equal(saved.candidate?.lastName, "Riga");
  assert.equal(saved.candidate?.birthDate, "2005-02-02");
  assert.equal(saved.candidate?.residence, "Pasig");
  assert.equal(saved.candidate?.employment, "Cainta");
  assert.equal(saved.candidate?.degree, "BSIT");
  assert.equal(saved.candidate?.phone, "09232311231");
  assert.equal(saved.candidate?.email, "john@example.org");
  assert.equal(saved.candidate?.notes, "");
  const repeat = await respondWithGroq(
    saved.state,
    "I confirm",
    saved.candidate,
  );
  assert.equal(repeat.candidate, undefined);
  const incomplete = await respondWithGroq(partial.state, "Save my details");
  assert.equal(incomplete.state.asked, "firstName");
  const name = await respondWithGroq(
    { ...partial.state, draft: { firstName: "Mrk" } },
    "Mark Riga",
  );
  assert.equal(name.state.asked, "birthDate");
  const review = await respondWithGroq(name.state, "Save my details");
  assert.equal(review.state.stage, "review");
  assert.equal(review.candidate, undefined);
  assert.equal(
    (await respondWithGroq(review.state, "I confirm")).candidate?.firstName,
    "Mark",
  );
  assert.equal(fetchMock.mock.calls.length, 0);
});

test("Groq guides intake while confirmation and handoff remain controlled by the app", async (t) => {
  const originalKey = process.env.GROQ_API_KEY;
  process.env.GROQ_API_KEY = "test-key";
  t.after(() => {
    if (originalKey === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = originalKey;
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
  const complete = await respondWithGroq(
    initial,
    "Ana Cruz\n02/01/2005\nCainta\nOrtigas\nBSIT\n09171234567\nana@example.org",
  );
  assert.equal(complete.state.stage, "review");
  const invalid = await respondWithGroq(
    initial,
    'Ana Cruz\n02/01/2005\nCainta\nOrtigas\nBSIT\n0947123456\nana"gmail.com',
  );
  assert.match(invalid.reply!.text, /10 digits.*11 digits/);
  const corrected = await respondWithGroq(invalid.state, "09171234567");
  assert.match(corrected.reply!.text, /missing the @ symbol/);
  assert.equal(calls, 0);
  const step = await respondWithGroq(initial, "I'm Ana Cruz");
  assert.equal(step.state.asked, "residence");
  assert.match(step.reply!.text, /Where do you live/);
  assert.equal(step.candidate, undefined);
  assert.equal(step.state.aiHistory?.length, 1);
  const review = await respondWithGroq(step.state, "Review my details");
  assert.equal(review.state.stage, "review");
  assert.equal(review.candidate, undefined);
  assert.equal(
    (await respondWithGroq(review.state, "Yes, save it")).candidate?.firstName,
    "Ana",
  );
  assert.equal(
    (await respondWithGroq(step.state, "Talk to an advisor")).state.stage,
    "paused",
  );
  assert.equal(calls, 1);
});

test("Groq cannot send messages before consent and failures fall back", async (t) => {
  const originalKey = process.env.GROQ_API_KEY;
  process.env.GROQ_API_KEY = "test-key";
  t.after(() => {
    if (originalKey === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = originalKey;
  });
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls++;
    return new Response(null, { status: 429 });
  });
  await respondWithGroq({ stage: "consent" }, "Ana Cruz");
  assert.equal(calls, 0);
  const fallback = await respondWithGroq(
    { stage: "intake", consentAt: "now", aiConsent: true, asked: "firstName" },
    "Ana Cruz",
  );
  assert.equal(calls, 1);
  assert.equal(fallback.state.draft?.firstName, "Ana");
});

test("invalid Groq output falls back without exposing response content", async (t) => {
  const originalKey = process.env.GROQ_API_KEY;
  process.env.GROQ_API_KEY = "test-key";
  t.after(() => {
    if (originalKey === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = originalKey;
  });
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      choices: [{ message: { content: '{"birthDate":"2099-01-01"}' } }],
    }),
  );
  assert.equal(await extractWithGroq("test"), undefined);
});
