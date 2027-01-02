// The `when` of an edge: comparisons as data, never code.

import {
  type Graph,
  GraphNode,
  type GraphValue,
  type OutputRef,
  type ParameterRef,
  type ValueType,
} from "./graph.ts";

type Scalar = string | number | boolean;

export type ValueRef = ParameterRef | OutputRef;

export type Comparison =
  | {
      readonly op: "eq" | "ne";
      readonly ref: ValueRef;
      readonly value: Scalar;
    }
  | {
      readonly op: "gt" | "gte" | "lt" | "lte";
      readonly ref: ValueRef;
      readonly value: number;
    }
  | {
      readonly op: "in";
      readonly ref: ValueRef;
      readonly value: readonly Scalar[];
    }
  | { readonly op: "empty"; readonly ref: ValueRef };

export type Condition =
  | Comparison
  | { readonly all: readonly Condition[] }
  | { readonly any: readonly Condition[] }
  | { readonly not: Condition };

/** The values a condition is read from. A value not given is missing. */
export type ConditionValues = {
  readonly parameters: Readonly<Record<string, GraphValue | undefined>>;
  /** By node id, then by output name. */
  readonly outputs: Readonly<
    Record<string, Readonly<Record<string, GraphValue | undefined>> | undefined>
  >;
};

const SCALARS: Partial<Record<ValueType, string>> = {
  text: "string",
  number: "number",
  boolean: "boolean",
};

/** What a reference names and its type, or why it names nothing. */
function referred(
  ref: ValueRef,
  graph: Graph,
): { name: string; type: ValueType } | { problem: string } {
  if ("parameter" in ref) {
    const found = graph.parameters?.find((p) => p.name === ref.parameter);
    return found
      ? { name: `parameter ${ref.parameter}`, type: found.type }
      : { problem: `unknown parameter ${ref.parameter}` };
  }
  const node = graph.nodes.find((n) => n.id === ref.node);
  if (!node) return { problem: `unknown node ${ref.node}` };
  const output = GraphNode.outputsOf(node).find((o) => o.name === ref.output);
  return output
    ? { name: `output ${ref.output} of node ${ref.node}`, type: output.type }
    : { problem: `unknown output ${ref.output} of node ${ref.node}` };
}

function comparisonProblem(
  comparison: Comparison,
  graph: Graph,
): string | undefined {
  const found = referred(comparison.ref, graph);
  if ("problem" in found) return found.problem;
  const { name, type } = found;
  const wrongRef = `${comparison.op} cannot read ${name}, which is ${type}`;
  const wrongValue = `${comparison.op} on ${name} needs ${type} to compare with`;
  const ofType = (value: Scalar) => typeof value === SCALARS[type];
  switch (comparison.op) {
    case "empty":
      return ["text", "list", "json"].includes(type) ? undefined : wrongRef;
    case "eq":
    case "ne":
      if (!SCALARS[type]) return wrongRef;
      return ofType(comparison.value) ? undefined : wrongValue;
    case "in":
      if (!SCALARS[type]) return wrongRef;
      return Array.isArray(comparison.value) && comparison.value.every(ofType)
        ? undefined
        : wrongValue;
    default:
      if (type !== "number") return wrongRef;
      return ofType(comparison.value) ? undefined : wrongValue;
  }
}

/** Every unknown reference and wrong type of a condition over `graph`. */
export function conditionProblems(
  condition: Condition,
  graph: Graph,
): readonly string[] {
  const nested = (list: readonly Condition[]) =>
    list.flatMap((c) => conditionProblems(c, graph));
  if ("all" in condition) return nested(condition.all);
  if ("any" in condition) return nested(condition.any);
  if ("not" in condition) return conditionProblems(condition.not, graph);
  const problem = comparisonProblem(condition, graph);
  return problem ? [problem] : [];
}

// Own keys only: a name such as `constructor` must not find a prototype.
function own<T>(
  record: Readonly<Record<string, T>>,
  key: string,
): T | undefined {
  return Object.hasOwn(record, key) ? record[key] : undefined;
}

function readValue(ref: ValueRef, values: ConditionValues) {
  if ("parameter" in ref) return own(values.parameters, ref.parameter);
  const outputs = own(values.outputs, ref.node);
  return outputs && own(outputs, ref.output);
}

/** A missing value is empty: `empty` holds for it and no other comparison. */
export function conditionHolds(
  condition: Condition,
  values: ConditionValues,
): boolean {
  const holds = (c: Condition) => conditionHolds(c, values);
  if ("all" in condition) return condition.all.every(holds);
  if ("any" in condition) return condition.any.some(holds);
  if ("not" in condition) return !holds(condition.not);
  const value = readValue(condition.ref, values);
  if (value === undefined || value === null) return condition.op === "empty";
  switch (condition.op) {
    case "eq":
      return value === condition.value;
    case "ne":
      return value !== condition.value;
    case "gt":
      return typeof value === "number" && value > condition.value;
    case "gte":
      return typeof value === "number" && value >= condition.value;
    case "lt":
      return typeof value === "number" && value < condition.value;
    case "lte":
      return typeof value === "number" && value <= condition.value;
    case "in":
      return condition.value.some((item) => item === value);
    case "empty":
      return (
        value === "" ||
        (typeof value === "object" && Object.keys(value).length === 0)
      );
  }
}
