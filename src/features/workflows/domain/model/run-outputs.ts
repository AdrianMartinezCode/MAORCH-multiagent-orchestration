// What a node returns against what it declares. The declarations cannot mark an
// output as optional, so every one is required on every outcome, except of a
// `workflow` node.

import {
  type AgentNode,
  GRAPH_CAPS,
  GraphNode,
  type GraphOutput,
  type GraphValue,
  type WorkflowNode,
} from "./graph.ts";
import { fits } from "./graph-check-values.ts";
import type { RunValues } from "./run.ts";

/** A text counts by its own bytes, any other value by those of its JSON. */
function bytesOf(value: GraphValue): number {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return new TextEncoder().encode(text).length;
}

/** What the declared outputs are held to. */
type Held = { readonly required: boolean; readonly capped: boolean };

/**
 * A nested run may end at an end that does not give every output, and the size
 * cap was applied where each of its values was made.
 */
function heldTo(node: GraphNode): Held {
  const nested = node.kind === "workflow";
  return { required: !nested, capped: !nested };
}

/** Every problem at once: an agent reads them and corrects its call. */
export function outputProblems(
  node: GraphNode,
  outputs: RunValues,
): readonly string[] {
  // The lists of a `for_each` are put together from its items, each of whose
  // outputs was held to the size cap on its own.
  const assembled = "forEach" in node && node.forEach !== undefined;
  const held = assembled ? { required: true, capped: false } : heldTo(node);
  return problemsIn(GraphNode.outputsOf(node), outputs, held);
}

export function outcomeProblems(
  outcomes: readonly string[],
  outcome: string,
): readonly string[] {
  return outcomes.includes(outcome)
    ? []
    : [`it has no outcome ${outcome} (use one of: ${outcomes.join(", ")})`];
}

/** The outcome and the outputs that one item of a `for_each` returned. */
export function itemProblems(
  node: AgentNode | WorkflowNode,
  outcome: string,
  outputs: RunValues,
): readonly string[] {
  return [
    ...outcomeProblems(node.outcomes, outcome),
    ...problemsIn(node.outputs ?? [], outputs, heldTo(node)),
  ];
}

function problemsIn(
  declared: readonly GraphOutput[],
  outputs: RunValues,
  { required, capped }: Held,
): readonly string[] {
  const names = declared.map((o) => o.name);
  const known = names.length > 0 ? `declared: ${names.join(", ")}` : "none are";
  const unknown = Object.keys(outputs)
    .filter((name) => !names.includes(name))
    .map((name) => `unknown output \`${name}\` (${known})`);
  const wrong = declared.flatMap(({ name, type }) => {
    const value = Object.hasOwn(outputs, name) ? outputs[name] : undefined;
    if (value === undefined) {
      return required ? [`missing output \`${name}\` (${type})`] : [];
    }
    if (!fits(value, type)) return [`output \`${name}\` must be ${type}`];
    return capped && bytesOf(value) > GRAPH_CAPS.outputBytes
      ? [`output \`${name}\` is over 16 KB: pass a path or a branch instead`]
      : [];
  });
  return [...unknown, ...wrong];
}
