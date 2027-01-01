// Check 8, and the `workflow` node against the shape it runs.

import {
  GRAPH_CAPS,
  type Graph,
  type GraphParameter,
  type GraphValue,
  type ItemRef,
  type OutputRef,
  type ParameterRef,
  type ValueType,
  type WithValue,
  type WorkflowNode,
} from "./graph.ts";
import {
  atNode,
  type GraphProblem,
  type KnownParts,
  type KnownShape,
} from "./graph-check-problem.ts";
import {
  fits,
  isOneOf,
  type MayNotHaveReturned,
  outputOf,
  parameterOf,
} from "./graph-check-values.ts";

type Filling =
  | { readonly parameter: ParameterRef }
  | { readonly output: OutputRef }
  | { readonly item: ItemRef }
  | { readonly fixed: GraphValue };

/** What a value of `with` is: an object with just these keys is a reference. */
function filling(value: WithValue): Filling {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    const object = value as Readonly<Record<string, unknown>>;
    const { parameter, node, output, item } = object;
    const keys = Object.keys(object).length;
    if (keys === 1 && typeof parameter === "string") {
      return { parameter: { parameter } };
    }
    if (keys === 2 && typeof node === "string" && typeof output === "string") {
      return { output: { node, output } };
    }
    if (keys === 1 && (item === true || typeof item === "string")) {
      return { item: { item } };
    }
  }
  return { fixed: value };
}

function wrongType(
  name: string,
  from: ValueType,
  to: ValueType,
): string | undefined {
  return to === "json" || from === to
    ? undefined
    : `\`with.${name}\` needs ${to} and is given ${from}.`;
}

function valueProblem(
  graph: Graph,
  node: WorkflowNode,
  wanted: GraphParameter,
  value: WithValue,
  notReturned: MayNotHaveReturned,
): string | undefined {
  const { name, type, allowed } = wanted;
  const given = filling(value);
  if ("item" in given) {
    return node.forEach
      ? undefined
      : `\`with.${name}\` takes an item, and this node has no \`for_each\`.`;
  }
  if ("parameter" in given) {
    const own = parameterOf(graph, given.parameter.parameter);
    return own
      ? wrongType(name, own.type, type)
      : `\`with.${name}\` names a parameter that is not declared.`;
  }
  if ("output" in given) {
    const output = outputOf(graph, given.output);
    if (!output) return `\`with.${name}\` names no output of a node.`;
    const needed = wanted.required && wanted.default === undefined;
    if (needed && notReturned(node.id, given.output.node)) {
      return `\`with.${name}\` is required, and \`${given.output.node}\` may not have returned by then.`;
    }
    return wrongType(name, output.type, type);
  }
  if (!fits(given.fixed, type)) return `\`with.${name}\` needs ${type}.`;
  return allowed && !isOneOf(given.fixed, allowed)
    ? `\`with.${name}\` is not an allowed value; use one of the shape's.`
    : undefined;
}

function withProblems(
  graph: Graph,
  node: WorkflowNode,
  shape: KnownShape,
  notReturned: MayNotHaveReturned,
): readonly (string | undefined)[] {
  const given = Object.entries(node.with ?? {});
  const names = new Set(given.map(([name]) => name));
  const missing = shape.parameters
    .filter((p) => p.required && p.default === undefined && !names.has(p.name))
    .map(
      (p) =>
        `The shape needs the parameter \`${p.name}\`; give it in \`with\`.`,
    );
  const values = given.map(([name, value]) => {
    const wanted = shape.parameters.find((p) => p.name === name);
    return wanted
      ? valueProblem(graph, node, wanted, value, notReturned)
      : `The shape has no parameter \`${name}\`; remove it from \`with\`.`;
  });
  return [...missing, ...values];
}

function shapeProblems(
  graph: Graph,
  node: WorkflowNode,
  known: KnownParts,
  notReturned: MayNotHaveReturned,
): readonly (string | undefined)[] {
  const { self } = known;
  const shape = Object.hasOwn(known.shapes, node.shape)
    ? known.shapes[node.shape]
    : undefined;
  if (
    self !== undefined &&
    [node.shape, ...(shape?.nests ?? [])].includes(self)
  ) {
    return [`\`${node.shape}\` would make the workflow contain itself.`];
  }
  if (!shape) {
    return [`No shape is named \`${node.shape}\`; use one that exists.`];
  }
  const problems: (string | undefined)[] = [];
  if (shape.depth + 1 > GRAPH_CAPS.nestingDepth) {
    problems.push(
      `\`${node.shape}\` would nest workflows more than ${GRAPH_CAPS.nestingDepth} deep; use a flatter shape.`,
    );
  }
  const outcomes = new Set(node.outcomes);
  const ends = new Set(shape.ends);
  if (
    outcomes.size !== ends.size ||
    !shape.ends.every((e) => outcomes.has(e))
  ) {
    problems.push(
      `The outcomes must be the ends of \`${node.shape}\`: ${shape.ends.join(", ")}.`,
    );
  }
  for (const { name, type } of node.outputs ?? []) {
    if (!shape.outputs.some((o) => o.name === name && o.type === type)) {
      problems.push(`\`${node.shape}\` returns no ${type} output \`${name}\`.`);
    }
  }
  return [...problems, ...withProblems(graph, node, shape, notReturned)];
}

export function nestedProblems(
  graph: Graph,
  known: KnownParts,
  notReturned: MayNotHaveReturned,
): readonly GraphProblem[] {
  return graph.nodes.flatMap((node) => {
    if (node.kind !== "workflow") return [];
    return shapeProblems(graph, node, known, notReturned).flatMap((problem) =>
      problem ? [{ at: atNode(node.id), problem }] : [],
    );
  });
}
