// The values of a graph against their types, and what a reference names.

import { EFFORTS } from "../../../../core/agent/domain/model/agent-fields.ts";
import {
  type Graph,
  GraphNode,
  type GraphOutput,
  type GraphValue,
  type OutputRef,
  type ValueType,
} from "./graph.ts";
import { reach } from "./graph-paths.ts";
import { returnsOf } from "./graph-returns.ts";

export function fits(value: GraphValue, type: ValueType): boolean {
  switch (type) {
    case "text":
      return typeof value === "string";
    case "number":
      return Number.isFinite(value);
    case "boolean":
      return typeof value === "boolean";
    case "list":
      return Array.isArray(value);
    case "json":
      return true;
  }
}

export const EFFORT_LIST = EFFORTS.join(", ");

export function isEffort(value: GraphValue): boolean {
  return (EFFORTS as readonly GraphValue[]).includes(value);
}

export function isOneOf(
  value: GraphValue,
  allowed: readonly GraphValue[],
): boolean {
  const text = JSON.stringify(value);
  return allowed.some((other) => JSON.stringify(other) === text);
}

/** A list with fewer items than its parameter's `min_items`. */
export function tooShort(value: GraphValue, minItems?: number): boolean {
  return (
    minItems !== undefined && Array.isArray(value) && value.length < minItems
  );
}

export function parameterOf(graph: Graph, name: string) {
  return graph.parameters?.find((p) => p.name === name);
}

/** The output a reference names, if its node has it. */
export function outputOf(
  graph: Graph,
  ref: OutputRef,
): GraphOutput | undefined {
  const node = graph.nodes.find((n) => n.id === ref.node);
  return node && GraphNode.outputsOf(node).find((o) => o.name === ref.output);
}

/**
 * Whether the node `before` may not have returned when `node` starts. It is not
 * judged without a way from the start to `node`: check 1 or 3 says that.
 */
export type MayNotHaveReturned = (node: string, before: string) => boolean;

export function mayNotHaveReturned(graph: Graph): MayNotHaveReturned {
  const returned = returnsOf(graph);
  const reached = reach(graph, graph.start);
  const started = graph.nodes.some((n) => n.id === graph.start);
  return (node, before) =>
    started &&
    (node === graph.start || reached.has(node)) &&
    !returned(node).has(before);
}
