// The parameters a `workflow` node gives the shape it runs, from its `with`.

import type { GraphValue, WithValue, WorkflowNode } from "./graph.ts";
import {
  outputValue,
  type RunValues,
  returnedExecutions,
  type WorkflowRun,
} from "./run.ts";

export type NestedParameters = {
  readonly values: RunValues;
  /** The names in `values` that an agent wrote: an output or an item. */
  readonly data: readonly string[];
};

type Filled = {
  readonly value: GraphValue | undefined;
  readonly data: boolean;
};

function field(value: GraphValue | undefined, name: string) {
  if (typeof value !== "object" || value === null) return undefined;
  const object = value as Readonly<Record<string, GraphValue>>;
  return Object.hasOwn(object, name) ? object[name] : undefined;
}

/** What one value of `with` gives: an object with just these keys refers. */
function filled(
  run: WorkflowRun,
  given: WithValue,
  item: GraphValue | undefined,
): Filled {
  const fixed = { value: given as GraphValue, data: false };
  if (typeof given !== "object" || given === null || Array.isArray(given)) {
    return fixed;
  }
  const {
    parameter,
    node,
    output,
    item: part,
  } = given as Readonly<Record<string, unknown>>;
  const keys = Object.keys(given).length;
  if (keys === 1 && typeof parameter === "string") {
    return {
      value: field(run.parameters, parameter),
      data: run.dataParameters.includes(parameter),
    };
  }
  if (keys === 2 && typeof node === "string" && typeof output === "string") {
    const last = returnedExecutions(run).findLast((e) => e.node === node);
    return { value: outputValue(last, output), data: true };
  }
  if (keys === 1 && part === true) return { value: item, data: true };
  if (keys === 1 && typeof part === "string") {
    return { value: field(item, part), data: true };
  }
  return fixed;
}

/** A reference that has no value is left out, so the shape's default holds. */
export function nestedParameters(
  run: WorkflowRun,
  node: WorkflowNode,
  item?: GraphValue,
): NestedParameters {
  const given = Object.entries(node.with ?? {}).flatMap(([name, value]) => {
    const found = filled(run, value, item);
    return found.value === undefined ? [] : [{ name, ...found }];
  });
  return {
    values: Object.fromEntries(
      given.map((g) => [g.name, g.value as GraphValue]),
    ),
    data: given.filter((g) => g.data).map((g) => g.name),
  };
}
