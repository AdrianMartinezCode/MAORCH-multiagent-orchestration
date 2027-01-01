// What a node returns against what it declares. The declarations cannot mark an
// output as optional, so every one is required on every outcome.

import { GRAPH_CAPS, GraphNode, type GraphValue } from "./graph.ts";
import { fits } from "./graph-check-values.ts";
import type { RunValues } from "./run.ts";

/** A text counts by its own bytes, any other value by those of its JSON. */
function bytesOf(value: GraphValue): number {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return new TextEncoder().encode(text).length;
}

/** Every problem at once: an agent reads them and corrects its call. */
export function outputProblems(
  node: GraphNode,
  outputs: RunValues,
): readonly string[] {
  const declared = GraphNode.outputsOf(node);
  const names = declared.map((o) => o.name);
  const known = names.length > 0 ? `declared: ${names.join(", ")}` : "none are";
  const unknown = Object.keys(outputs)
    .filter((name) => !names.includes(name))
    .map((name) => `unknown output \`${name}\` (${known})`);
  const wrong = declared.flatMap(({ name, type }) => {
    const value = Object.hasOwn(outputs, name) ? outputs[name] : undefined;
    if (value === undefined) return [`missing output \`${name}\` (${type})`];
    if (!fits(value, type)) return [`output \`${name}\` must be ${type}`];
    return bytesOf(value) > GRAPH_CAPS.outputBytes
      ? [`output \`${name}\` is over 16 KB: pass a path or a branch instead`]
      : [];
  });
  return [...unknown, ...wrong];
}
