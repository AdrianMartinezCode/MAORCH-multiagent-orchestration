// A whole golden file at once: a missing, an extra or a changed entry fails.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { expect } from "vitest";

/**
 * Checks `entries` (already masked) against `test/contract/<name>.json`,
 * which holds them sorted; `GOLDEN_RECORD=1` rewrites it.
 */
export function snapshot(name: string, entries: Record<string, unknown>) {
  const file = join(import.meta.dirname, `${name}.json`);
  const sorted = Object.fromEntries(
    Object.keys(entries)
      .sort()
      .map((key) => [key, entries[key]]),
  );
  const actual = JSON.parse(JSON.stringify(sorted)) as object;
  if (process.env.GOLDEN_RECORD === "1") {
    writeFileSync(file, `${JSON.stringify(actual, null, 2)}\n`);
  }
  expect(
    existsSync(file),
    `${basename(file)} is missing; record it with GOLDEN_RECORD=1`,
  ).toBe(true);
  const saved = JSON.parse(readFileSync(file, "utf8")) as object;
  expect(Object.keys(actual)).toEqual(Object.keys(saved));
  expect(actual).toEqual(saved);
}
