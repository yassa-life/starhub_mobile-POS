// node --test lib/fetchAll.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { fetchAll } from "./supabase/fetchAll.ts";

const table = n => (from, to) => Promise.resolve({ data: Array.from({ length: n }, (_, i) => i).slice(from, to + 1), error: null });

test("reads past the 1000-row limit, once each", async () => {
  for (const n of [0, 999, 1000, 2500, 5000, 5001]) assert.deepEqual((await fetchAll(table(n))).data, [...Array(n).keys()]);
});
test("an error returns no partial rows", async () => {
  const r = await fetchAll(from => from ? Promise.resolve({ data: null, error: { message: "x" } }) : table(5000)(0, 999));
  assert.equal(r.data.length, 0);
  assert.equal(r.error.message, "x");
});
