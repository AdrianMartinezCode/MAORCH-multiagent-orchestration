import assert from "node:assert/strict";
import { test } from "node:test";
import { slugify } from "../src/slug.ts";

test("lowercases and joins words with dashes", () => {
  assert.equal(slugify("Hello World"), "hello-world");
});

test("drops punctuation and collapses runs of separators", () => {
  assert.equal(slugify("Hello,   World!!"), "hello-world");
  assert.equal(slugify("a -- b __ c"), "a-b-c");
});

test("trims dashes from both ends", () => {
  assert.equal(slugify("  --Title--  "), "title");
});

test("keeps digits", () => {
  assert.equal(slugify("Top 10 tips"), "top-10-tips");
});

test("an empty or symbol-only title gives an empty slug", () => {
  assert.equal(slugify(""), "");
  assert.equal(slugify("!!!"), "");
});
