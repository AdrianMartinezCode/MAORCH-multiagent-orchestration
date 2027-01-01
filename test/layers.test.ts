// The layer and naming rules of docs/standards (ADR 0206), over the real src/;
// test/layers/rules.ts describes them, and test/layers/*.test.ts test them over
// samples. Every `src/**/*.ts` is classified by its path and `web/src` may
// import only `src/contract/`. Any violation fails, an unplaced file included.
// Scan limits: static specifiers only (scripts/lib/specifiers.ts), banned
// calls and exported names by text with comments removed; computed imports
// need review.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { applyOldNames, type OldNames } from "./layers/old-names.ts";
import { findViolations, missingTests } from "./layers/rules.ts";
import { PORT_KINDS } from "./layers/suffixes.ts";

const root = join(import.meta.dirname, "..");

/** `src/**\/*.ts` and `web/src/**\/*.{ts,tsx}` as repo-relative path to source. */
function sources(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [dir, ext] of [
    ["src", /\.ts$/],
    ["web/src", /\.tsx?$/],
  ] as const) {
    for (const rel of readdirSync(join(root, dir), { recursive: true })) {
      const file = `${dir}/${String(rel).replaceAll("\\", "/")}`;
      if (ext.test(file)) out[file] = readFileSync(join(root, file), "utf8");
    }
  }
  return out;
}

it("no file breaks a layer rule", () => {
  const list = join(root, "test/layers-old-names.json");
  const listed: OldNames = JSON.parse(readFileSync(list, "utf8"));
  expect(
    applyOldNames(findViolations(sources()), listed),
    "layer violations; `pnpm layers:prune` drops fixed entries",
  ).toEqual([]);
});

it("the port kinds are the ones components.md lists for out ports", () => {
  const doc = readFileSync(join(root, "docs/standards/components.md"), "utf8");
  const section = doc.split("\n## Out ports")[1]?.split("\n## ")[0] ?? "";
  const kinds = section
    .split("\n")
    .filter((line) => line.startsWith("|"))
    .flatMap((line) => [
      ...(line.split("|")[1] ?? "").matchAll(/\*\*(\w+)\*\*/g),
    ])
    .map((match) => match[1]);
  expect(PORT_KINDS).toEqual(kinds);
});

it("every use case has a test under its entity", () => {
  const tests = readdirSync(join(root, "test/core"), { recursive: true }).map(
    (rel) => `test/core/${String(rel).replaceAll("\\", "/")}`,
  );
  expect(missingTests(sources(), tests)).toEqual([]);
});
