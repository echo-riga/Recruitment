test("total tenure plus a skill remains separate from skill-specific dates", async () => {
  const c = await interpretPrompt(
    "2+ years of employment and programming skills",
  );
  assert.ok(c && !c.scoped);
  assert.equal(c.groups[0].label, "programming");
  assert.ok(
    qualifies(read("Work history\nCashier 2018-2022\nSkills: Python", c), c),
  );
});
import { test } from "node:test";
import assert from "node:assert/strict";
import { interpretPrompt, type Criteria } from "../src/lib/rank-prompt";
import { assessText, qualifies } from "../src/lib/resume-match";
delete process.env.CLOUDFLARE_API_TOKEN;
function read(text: string, c: Criteria) {
  const result = assessText("id", text, c);
  assert.ok("reading" in result);
  return result.reading;
}
test("programming skills rank by distinct and applied evidence without dates", async () => {
  const c = await interpretPrompt("rank candidates with skills of programming");
  assert.ok(c);
  const applied = read("Built Python automation with JavaScript", c);
  const listed = read("Skills: Python Python Python", c);
  assert.equal(listed.score, 1);
  assert.equal(applied.score, 4);
  assert.match(applied.evidence[0], /Built Python/);
  assert.ok(qualifies(applied, c));
  assert.equal(
    qualifies(read("No experience with Python\nSales advisor", c), c),
    false,
  );
  assert.ok("problem" in assessText("id", " ", c));
});
test("match whole technologies and enforce required groups", async () => {
  const both = await interpretPrompt("Python and SQL");
  const either = await interpretPrompt("Python or SQL");
  assert.ok(both && either);
  assert.equal(qualifies(read("Python", both), both), false);
  assert.equal(qualifies(read("Python", either), either), true);
  assert.equal(qualifies(read("Python, SQL", both), both), true);
  for (const [language, other] of [
    ["Java", "JavaScript"],
    ["C++", "C#"],
    ["C#", "C++"],
  ]) {
    const c = await interpretPrompt(language);
    assert.ok(c);
    assert.equal(qualifies(read(other, c), c), false);
    assert.ok(qualifies(read(language, c), c));
  }
  assert.equal(await interpretPrompt("rank by age"), undefined);
});
test("role dates never borrow unrelated tenure", async () => {
  const c = await interpretPrompt("2+ years in customer service");
  assert.ok(c?.scoped);
  const text =
    "Work Experience\nManager 2010 - 2020\nCustomer support\nJan 2021 - Dec 2021";
  const r = read(text, c);
  assert.equal(r.experience?.months, 12);
  assert.equal(qualifies(r, c), false);
  assert.ok(qualifies(read(text.replace("Dec 2021", "Dec 2022"), c), c));
  assert.ok(
    "problem" in assessText("id", "Customer support\nManager 2010 - 2020", c),
  );
});
test("AI derives new terms from only the prompt and literal evidence controls scores", async (t) => {
  process.env.CLOUDFLARE_ACCOUNT_ID = "1".repeat(32);
  process.env.CLOUDFLARE_API_TOKEN = "mock";
  t.after(() => {
    delete process.env.CLOUDFLARE_API_TOKEN;
    delete process.env.CLOUDFLARE_ACCOUNT_ID;
  });
  const prompt = "Find candidates skilled in spatial analysis";
  t.mock.method(globalThis, "fetch", async (_: unknown, o: RequestInit) => {
    assert.deepEqual(
      JSON.parse(JSON.parse(String(o.body)).messages[1].content),
      { prompt },
    );
    const content = JSON.stringify({
      valid: true,
      criteria: {
        minimum: 0,
        groups: [{ label: "Spatial analysis", terms: ["QGIS", "ArcGIS"] }],
      },
    });
    return Response.json({ choices: [{ message: { content } }] });
  });
  const c = await interpretPrompt(prompt);
  assert.ok(c?.source === "AI");
  assert.ok(qualifies(read("Created maps in QGIS", c), c));
  assert.equal(qualifies(read("Maps", c), c), false);
});
