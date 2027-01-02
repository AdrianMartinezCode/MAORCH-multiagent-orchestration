// Whether a default file says something else than the stored version, and which
// defaults a default cannot do without.

import type { DefaultShapeFile } from "./default-shape.ts";
import type { Graph } from "./graph.ts";
import { nestedRefs } from "./shape-nesting.ts";
import type { ShapeDraft } from "./shape-request.ts";

/** Equal values, whatever the order of the fields of their objects. */
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) return false;
  const x = a as Readonly<Record<string, unknown>>;
  const y = b as Readonly<Record<string, unknown>>;
  const keys = Object.keys(x);
  return (
    Array.isArray(a) === Array.isArray(b) &&
    keys.length === Object.keys(y).length &&
    keys.every((key) => Object.hasOwn(y, key) && same(x[key], y[key]))
  );
}

/** The name apart, which is what a default is known by. */
export function sameContent(held: ShapeDraft, draft: ShapeDraft): boolean {
  return (
    held.title === draft.title &&
    held.description === draft.description &&
    held.whenToUse === draft.whenToUse &&
    held.notFor === draft.notFor &&
    same(held.graph, draft.graph)
  );
}

/** The defaults that `graph` nests; a default nests no other shape. */
export function nestedDefaults(graph: Graph): readonly string[] {
  return nestedRefs(graph).map((ref) => ref.replace(/^global:/, ""));
}

/**
 * Whether the server starts the default `name`: as its file says or, when that
 * file is broken, as the store held it. One whose file is gone is started by
 * nobody, so it keeps nothing on.
 */
export function systemDefault(
  name: string,
  files: readonly DefaultShapeFile[],
  held: boolean,
): boolean {
  const file = files.find((f) => f.name === name);
  if (file && "draft" in file) return file.system;
  const there =
    file || files.some((f) => "problems" in f && f.declared === name);
  return !!there && held;
}

/**
 * For each default that a `system` one nests, at any level, the `system` ones
 * that need it, by name. It stays on with them, as if it were `system`.
 */
export function neededBy(
  system: readonly string[],
  nests: (name: string) => readonly string[],
): ReadonlyMap<string, readonly string[]> {
  const out = new Map<string, string[]>();
  for (const root of [...system].sort()) {
    const seen = new Set<string>([root]);
    const queue = [root];
    for (const name of queue) {
      for (const nested of nests(name)) {
        if (seen.has(nested)) continue;
        seen.add(nested);
        queue.push(nested);
        out.set(nested, [...(out.get(nested) ?? []), root]);
      }
    }
  }
  return out;
}

/**
 * Adds to `out` every default that nests one of `out` or one there is not, at
 * any level, with the reason. `why` says what is the matter with the nested one.
 */
export function leftOut(
  graphs: ReadonlyMap<string, Graph>,
  out: Map<string, string>,
  why: (name: string) => string,
): void {
  let grew = true;
  while (grew) {
    grew = false;
    for (const [name, graph] of graphs) {
      if (out.has(name)) continue;
      const nested = nestedDefaults(graph).find(
        (n) => !graphs.has(n) || out.has(n),
      );
      if (nested === undefined) continue;
      out.set(name, `it nests \`${nested}\`, which ${why(nested)}`);
      grew = true;
    }
  }
}
