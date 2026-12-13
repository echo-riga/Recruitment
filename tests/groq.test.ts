import { test } from "node:test";
import assert from "node:assert/strict";
import { extractWithGroq } from "../src/lib/groq";
import { respond } from "../src/lib/messenger";

test("Groq extraction validates output and keeps the applicant review step", async (t) => {
  const originalKey = process.env.GROQ_API_KEY;
  process.env.GROQ_API_KEY = "test-key";
  t.after(() => {
    if (originalKey === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = originalKey;
  });
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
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
  });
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
