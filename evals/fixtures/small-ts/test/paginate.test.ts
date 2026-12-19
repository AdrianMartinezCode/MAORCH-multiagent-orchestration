import assert from "node:assert/strict";
import { test } from "node:test";
import { paginate } from "../src/paginate.ts";

test("a page holds at most size items", () => {
  assert.equal(paginate([1, 2, 3, 4, 5, 6, 7], 1, 3).length, 3);
});

test("a page past the end is empty", () => {
  assert.deepEqual(paginate([1, 2, 3], 9, 3), []);
});
