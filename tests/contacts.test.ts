import { test } from "node:test";
import assert from "node:assert/strict";
import { directory, findPeople, type Entry } from "../src/lib/contacts";

const form: Entry = {
  id: "a",
  profile: "a",
  name: "Sam Lee",
  email: "Sam@example.com",
  phone: "+63 917 123 4567",
  role: "lead",
  channel: "website",
  source: "website",
  first: "2026-06-01",
  last: "2026-06-02",
  sender: "Sam@example.com",
};

test("Contact suggestions normalize Philippine numbers, deduplicate matches and never merge on contact input", () => {
  const { list, matches, people } = directory([
    form,
    {
      ...form,
      id: "b",
      profile: "b",
      email: "sam@example.com",
      phone: "09171234567",
    },
    { ...form, id: "c", profile: "c", email: "", phone: "09171234567" },
    { ...form, id: "d", profile: "d", email: "", phone: "" },
  ]);
  assert.equal(list.length, 4);
  assert.equal(matches(people.get("a")!).length, 2);
  assert.equal(people.get("d")!.matches, 0);
  assert.equal(findPeople(list, "0917 123").length, 3);
  assert.equal(findPeople(list, "SAM@").length, 2);
});
test("Confirmed profiles retain both roles, alternate addresses and last activity", () => {
  const { list } = directory([
    form,
    {
      ...form,
      id: "b",
      role: "client",
      channel: "directory",
      name: "Sam Cruz",
      last: "2026-06-09",
      email: "other@example.com",
    },
    {
      ...form,
      id: "c",
      role: "candidate",
      channel: "directory",
      last: "2026-06-07",
    },
  ]);
  assert.equal(list.length, 1);
  assert.deepEqual(list[0].roles, ["client", "candidate"]);
  assert.equal(list[0].source, "website");
  assert.equal(list[0].name, "Sam Cruz");
  assert.equal(list[0].last, "2026-06-09");
  assert.equal(findPeople(list, "sam@example.com").length, 1);
});
