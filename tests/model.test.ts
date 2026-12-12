import { test } from "node:test";
import assert from "node:assert/strict";
import {
  candidateSchema,
  emptyFilters,
  filterCandidates,
  reviewImport,
} from "../src/lib/model";
import { sampleCandidates } from "../src/lib/sample";
import { parseCsv } from "../src/lib/spreadsheets";
test("filters combine with AND and OR, and unknown values remain distinct", () => {
  const rows = sampleCandidates;
  const f = { ...emptyFilters, residence: "Pasig", exam: "Passed" };
  assert.ok(
    filterCandidates(rows, f).every(
      (c) => c.residence === "Pasig" && c.exam === "Passed",
    ),
  );
  assert.ok(
    filterCandidates(rows, { ...f, mode: "OR" }).length >
      filterCandidates(rows, f).length,
  );
  assert.ok(
    filterCandidates(rows, { ...emptyFilters, exam: "Failed" }).every(
      (c) => c.exam === "Failed",
    ),
  );
  assert.ok(
    filterCandidates(rows, { ...emptyFilters, exam: "Unknown" }).every(
      (c) => c.exam === "Unknown",
    ),
  );
});
test("name-only matches are withheld and blank cells preserve existing data", () => {
  const c = sampleCandidates[1];
  const base = { firstName: c.firstName, lastName: c.lastName };
  assert.equal(reviewImport([base], [c])[0].action, "Review");
  const p = reviewImport(
    [{ ...base, email: c.email, residence: "Cebu", degree: "", exam: "" }],
    [c],
  )[0];
  assert.equal(p.action, "Update");
  assert.equal(p.candidate?.degree, c.degree);
  assert.equal(p.candidate?.exam, c.exam);
  assert.equal(p.candidate?.residence, "Cebu");
  assert.equal(p.candidate?.id, c.id);
});
test("conflicting identities and ambiguous matches are never auto-updated", () => {
  const c = sampleCandidates[1];
  assert.equal(
    reviewImport(
      [{ firstName: "Different", lastName: "Person", email: c.email }],
      [c],
    )[0].action,
    "Review",
  );
  assert.equal(
    reviewImport(
      [{ firstName: c.firstName, lastName: c.lastName, email: c.email }],
      [c, { ...c, id: crypto.randomUUID() }],
    )[0].action,
    "Review",
  );
});
test("duplicate rows do not add two copies", () => {
  const row = {
    firstName: "Test",
    lastName: "Candidate",
    email: "test@example.com",
  };
  const review = reviewImport([row, row], []);
  assert.equal(review[0].action, "Add");
  assert.equal(review[1].action, "Skip");
});
test("a nonnumeric phone never acts as a strong identity match", () => {
  const c = sampleCandidates[0];
  const p = reviewImport(
    [{ firstName: c.firstName, lastName: c.lastName, phone: "not recorded" }],
    [c],
  );
  assert.equal(p[0].action, "Review");
});
test("invalid dates and invalid enum values are rejected", () => {
  const row = {
    firstName: "Test",
    lastName: "Candidate",
    birthDate: "2000-02-31",
  };
  assert.equal(reviewImport([row], [])[0].action, "Invalid");
  assert.equal(
    reviewImport([{ ...row, birthDate: "", exam: "Maybe" }], [])[0].action,
    "Invalid",
  );
  assert.equal(
    candidateSchema.safeParse({ ...sampleCandidates[0], age: 200 }).success,
    false,
  );
});
test("CSV supports quoted commas, newlines, escaped quotes and BOM", () => {
  assert.deepEqual(
    parseCsv('\uFEFFFirst name,Notes\r\nTest,"Hello, ""world""\nAgain"'),
    [
      ["First name", "Notes"],
      ["Test", 'Hello, "world"\nAgain'],
    ],
  );
  assert.throws(() => parseCsv('Name\n"unclosed'));
});
