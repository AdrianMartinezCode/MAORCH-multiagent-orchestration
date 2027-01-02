// Whether a list holds the same findings as before, for an `unchanged` edge.

import type { GraphValue } from "./graph.ts";

/** One item of a list, for comparing rounds: lower case, words only. */
export function unchangedKey(item: GraphValue): string {
  const text = typeof item === "string" ? item : JSON.stringify(item);
  return text
    .toLowerCase()
    .replace(/[^a-z0-9:./_-]+/g, " ")
    .replace(/[.\s]+$/, "")
    .trim();
}

/** Two lists with the same keys, in any order. Anything else is a change. */
export function sameFindings(
  before: GraphValue | undefined,
  now: GraphValue | undefined,
): boolean {
  if (!Array.isArray(before) || !Array.isArray(now)) return false;
  const old = new Set(before.map(unchangedKey));
  const current = new Set(now.map(unchangedKey));
  return old.size === current.size && [...current].every((k) => old.has(k));
}
