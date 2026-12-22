import test from "node:test";
import assert from "node:assert/strict";
import { zipSync, strToU8 } from "fflate";
import { employment } from "../src/lib/employment";
import { interpretPrompt } from "../src/lib/rank-prompt";
import { readText } from "../src/lib/messenger-cv";

test("numeric periods and combined totals use complete months", () => {
  assert.equal(employment("Employment: 2020-01 to 2021-12")?.months, 24);
  assert.equal(employment("Employment: 01/01/2020 to 12/31/2021")?.months, 24);
  assert.equal(
    employment("2 years and 6 months of work experience")?.months,
    30,
  );
});
delete process.env.CLOUDFLARE_API_TOKEN;
test("inclusive employment prompts work offline without silently ignoring extra criteria", async () => {
  for (const prompt of [
    "rank them with the employment that has 2+ years",
    "2 years minimum exp",
    "rank candidates with at least 24 months of work experience",
  ]) {
    assert.deepEqual(await interpretPrompt(prompt), {
      minimum: 24,
      groups: [],
      mode: "all",
      scoped: false,
      source: "Local",
    });
  }
  assert.deepEqual(await interpretPrompt("1.5 yrs"), {
    minimum: 18,
    groups: [],
    mode: "all",
    scoped: false,
    source: "Local",
  });
  assert.deepEqual(await interpretPrompt("Rank by work experience"), {
    minimum: 0,
    groups: [],
    mode: "all",
    scoped: false,
    source: "Local",
  });
  assert.equal((await interpretPrompt("2 years in sales"))?.scoped, true);
  assert.equal(await interpretPrompt("less than 2 years"), undefined);
});
test("AI fallback receives only the prompt and validates month limits", async (t) => {
  process.env.CLOUDFLARE_API_TOKEN = "mock";
  process.env.CLOUDFLARE_ACCOUNT_ID = "0".repeat(32);
  t.after(() => {
    delete process.env.CLOUDFLARE_API_TOKEN;
    delete process.env.CLOUDFLARE_ACCOUNT_ID;
  });
  const prompt = "May dalawang taon na trabaho";
  let minimum = 24;
  t.mock.method(globalThis, "fetch", async (_: unknown, opts: RequestInit) => {
    const messages = JSON.parse(String(opts.body)).messages;
    assert.deepEqual(JSON.parse(messages[1].content), { prompt });
    return Response.json({
      choices: [
        {
          message: {
            content: JSON.stringify({ valid: true, criteria: { minimum } }),
          },
        },
      ],
    });
  });
  assert.deepEqual(await interpretPrompt(prompt), {
    minimum: 24,
    groups: [],
    mode: "all",
    scoped: false,
    source: "AI",
  });
  minimum = -1;
  assert.notEqual((await interpretPrompt(prompt))?.source, "AI");
});
test("jobs merge across overlapping months, excluding school and gaps", () => {
  const text =
    "Education\n2014-2018\nWork Experience\nJan 2020 – Dec 2021\n02/2021 to 02/2022\nMarch 2023 - April 2023\nCertifications\n2010 - 2020";
  assert.deepEqual(employment(text), {
    months: 28,
    evidence: [
      "Jan 2020 – Dec 2021",
      "02/2021 to 02/2022",
      "March 2023 - April 2023",
    ],
    estimated: false,
  });
  assert.equal(employment("Assistant Jan 2020 - Nov 2021")?.months, 23);
  assert.equal(employment("Manager Jan 2020 - Dec 2021")?.months, 24);
  assert.equal(
    employment("Manager JAN 2020 - Present", new Date("2021-12-31T16:00Z"))
      ?.months,
    24,
  );
  assert.equal(employment("Education\n2010 - 2020"), undefined);
  assert.equal(employment("Employment\n2034 to 2036\n2023 to 2019"), undefined);
  assert.equal(employment(""), undefined);
});
test("year estimates and reported totals aren't added to dated work", () => {
  assert.equal(
    employment("Work history\n2018-2020\n10 years of experience")?.months,
    24,
  );
  assert.equal(employment("Work history\n2018-2020")?.estimated, true);
  assert.equal(employment("2+ years of professional experience")?.months, 24);
  assert.equal(employment("Employment experience: 18 months")?.months, 18);
});
test("read employment evidence from a DOCX body", async () => {
  const bytes = Buffer.from(
    zipSync({
      "word/document.xml": strToU8(
        "<w:document><w:p>Work experience</w:p><w:p>January 2021 to December 2022</w:p></w:document>",
      ),
    }),
  );
  assert.equal(employment(await readText(bytes, "docx", true))?.months, 24);
});
