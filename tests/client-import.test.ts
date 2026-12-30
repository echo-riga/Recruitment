import { test } from "node:test";
import assert from "node:assert/strict";
import { reviewClientImport, type Client } from "../src/lib/agency";

const existing: Client = {
  status: "Active",
  id: "c5a1267f-230a-443b-9f6d-0a69148470bb",
  name: "Ana Cruz",
  email: "ana@example.com",
  phone: "09123456789",
  address: "Pasig",
  notes: "Existing note",
  updatedAt: "2026-01-01T00:00:00.000Z",
};
test("client imports update only strong matches and preserve blank values", () => {
  const review = reviewClientImport(
    [
      {
        name: "Ana Cruz",
        email: "ana@example.com",
        address: "Makati",
        notes: "",
      },
      { name: "Ana Cruz" },
      { name: "Other Name", email: "ana@example.com" },
      { name: "New Client", email: "not-an-email" },
      { name: "New Client", email: "new@example.com" },
      { name: "New Client", email: "new@example.com" },
    ],
    [existing],
  );
  assert.deepEqual(
    review.map((item) => item.action),
    ["Update", "Review", "Review", "Invalid", "Add", "Skip"],
  );
  assert.equal(review[0].client?.address, "Makati");
  assert.equal(review[0].client?.notes, "Existing note");
  assert.equal(review[0].client?.id, existing.id);
});

test("blank imports keep client status and new rows default to New", () => {
  const [keep, add, update, invalid] = reviewClientImport(
    [
      { name: existing.name, email: existing.email, status: "" },
      { name: "Lee" },
      { name: existing.name, email: existing.email, status: "Inactive" },
      { name: "Unknown", status: "Test" },
    ],
    [existing],
  );
  assert.equal(keep.client?.status, "Active");
  assert.equal(add.client?.status, "New");
  assert.equal(update.client?.status, "Inactive");
  assert.equal(invalid.action, "Invalid");
});
