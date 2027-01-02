// The parameters a `workflow` node gives the shape it runs, from its `with`.

import { type GraphValue, WithValue, type WorkflowNode } from "./graph.ts";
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

/** What one value of `with` gives. */
function filled(
  run: WorkflowRun,
  given: WithValue,
  item: GraphValue | undefined,
): Filled {
  const found = WithValue.filling(given);
  if ("parameter" in found) {
    const name = found.parameter.parameter;
    return {
      value: field(run.parameters, name),
      data: run.dataParameters.includes(name),
    };
  }
  if ("output" in found) {
    const { node, output } = found.output;
    const last = returnedExecutions(run).findLast((e) => e.node === node);
    return { value: outputValue(last, output), data: true };
  }
  if ("item" in found) {
    const part = found.item.item;
    return { value: part === true ? item : field(item, part), data: true };
  }
  return { value: found.fixed, data: false };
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
