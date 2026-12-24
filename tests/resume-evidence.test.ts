import test from "node:test";
import assert from "node:assert/strict";
import { assessEvidence, workExcerpts } from "../src/lib/resume-evidence";
import { assessText, type Assessment } from "../src/lib/resume-match";
import { interpretPrompt } from "../src/lib/rank-prompt";

test("broad programming prompts support typos and semantic evidence without a language", async (t) => {
  process.env.CLOUDFLARE_ACCOUNT_ID = "a".repeat(32);
  process.env.CLOUDFLARE_API_TOKEN = "mock";
  t.after(() => {
    delete process.env.CLOUDFLARE_API_TOKEN;
    delete process.env.CLOUDFLARE_ACCOUNT_ID;
  });
  const plan = await interpretPrompt("rank them by their pgorammign skills");
  assert.ok(plan);
  assert.equal(plan.groups[0].label, "programming");
  const text =
    "Sample Person\nEmail: test@example.org\nMobile: 09171234567\nWork Experience\nImplemented a compiler and optimized its parser\nSample Person developed an interpreter\nReferences\nBuilt Python apps";
  const lines = workExcerpts(text, plan, ["Sample", "Person"]);
  assert.equal(lines.length, 2);
  const rows: Assessment[] = [assessText("private-id", text, plan)];
  let line = 0;
  const mock = t.mock.method(
    globalThis,
    "fetch",
    async (_: unknown, o: RequestInit) => {
      const content = JSON.stringify({
        rows: [{ index: 0, matches: [{ group: 0, strength: 4, line }] }],
      });
      return Response.json({ choices: [{ message: { content } }] });
    },
  );
  await assessEvidence(plan, rows, [lines]);
  const body = String(mock.mock.calls[0].arguments[1]?.body);
  assert.doesNotMatch(
    body,
    /private-id|Sample Person|example.org|09171234567|Built Python apps/,
  );
  assert.ok("reading" in rows[0]);
  assert.equal(rows[0].reading.score, 4);
  assert.match(rows[0].reading.evidence[0], /Implemented a compiler/);
  assert.equal(rows[0].reading.semantic, true);
  line = 9;
  const invalid = [assessText("other", "Python", plan)];
  const original = structuredClone(invalid);
  await assessEvidence(plan, invalid, [["Python"]]);
  assert.deepEqual(invalid, original);
});
