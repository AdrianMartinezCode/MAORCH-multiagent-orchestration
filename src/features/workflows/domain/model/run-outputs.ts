// What a node returns against what it declares. The declarations cannot mark an
// output as optional, so every one is required on every outcome.

import {
  GRAPH_CAPS,
  GraphNode,
  type GraphOutput,
  type GraphValue,
} from "./graph.ts";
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
  // The lists of a `for_each` are put together from its items, each of whose
  // outputs was held to the size cap on its own.
  const assembled = "forEach" in node && node.forEach !== undefined;
  return problemsIn(GraphNode.outputsOf(node), outputs, !assembled);
}

/** The outcome and the outputs that a node, or one item of it, returned. */
export function returnProblems(
  outcomes: readonly string[],
  declared: readonly GraphOutput[],
  outcome: string,
  outputs: RunValues,
): readonly string[] {
  const unknown = outcomes.includes(outcome)
    ? []
    : [`it has no outcome ${outcome} (use one of: ${outcomes.join(", ")})`];
  return [...unknown, ...problemsIn(declared, outputs, true)];
}

function problemsIn(
  declared: readonly GraphOutput[],
  outputs: RunValues,
  capped: boolean,
): readonly string[] {
  const names = declared.map((o) => o.name);
  const known = names.length > 0 ? `declared: ${names.join(", ")}` : "none are";
  const unknown = Object.keys(outputs)
    .filter((name) => !names.includes(name))
    .map((name) => `unknown output \`${name}\` (${known})`);
  const wrong = declared.flatMap(({ name, type }) => {
    const value = Object.hasOwn(outputs, name) ? outputs[name] : undefined;
    if (value === undefined) return [`missing output \`${name}\` (${type})`];
    if (!fits(value, type)) return [`output \`${name}\` must be ${type}`];
    return capped && bytesOf(value) > GRAPH_CAPS.outputBytes
      ? [`output \`${name}\` is over 16 KB: pass a path or a branch instead`]
      : [];
  });
  return [...unknown, ...wrong];
}
