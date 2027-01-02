// Check 8, and the `workflow` node against the shape it runs.

import {
  GRAPH_CAPS,
  type Graph,
  type GraphParameter,
  type ValueType,
  WithValue,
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

/**
 * The parameters of `graph` that choose the agent of a node, there or in a shape
 * it passes them on to: the `agentParameters` of the shape made from it.
 */
export function agentParameters(
  graph: Graph,
  shapes: KnownParts["shapes"],
): readonly string[] {
  const names = graph.nodes.flatMap((node) => {
    if (node.kind === "agent") {
      const { agent } = node;
      return typeof agent === "object" && "parameter" in agent
        ? [agent.parameter]
        : [];
    }
    if (node.kind !== "workflow") return [];
    const chosen = Object.hasOwn(shapes, node.shape)
      ? shapes[node.shape]?.agentParameters
      : undefined;
    return Object.entries(node.with ?? {}).flatMap(([name, value]) => {
      const given = WithValue.filling(value);
      return chosen?.includes(name) && "parameter" in given
        ? [given.parameter.parameter]
        : [];
    });
  });
  return [...new Set(names)];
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

/** A result may not choose any agent it likes: only one the shape lists. */
function anyAgentProblem(
  shape: KnownShape,
  { name, allowed }: GraphParameter,
): string | undefined {
  return shape.agentParameters.includes(name) && !allowed
    ? `\`with.${name}\` chooses an agent and is filled with a result; the shape must list its \`allowed\` values.`
    : undefined;
}

function valueProblem(
  graph: Graph,
  node: WorkflowNode,
  shape: KnownShape,
  wanted: GraphParameter,
  value: WithValue,
  notReturned: MayNotHaveReturned,
): string | undefined {
  const { name, type, allowed } = wanted;
  if (WithValue.nearlyReference(value)) {
    return `\`with.${name}\` is nearly a reference; write exactly \`{ "parameter": "<name>" }\`, \`{ "node": "<id>", "output": "<name>" }\` or \`{ "item": true }\` (or a field of the item).`;
  }
  const given = WithValue.filling(value);
  if ("item" in given) {
    return node.forEach
      ? anyAgentProblem(shape, wanted)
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
    return wrongType(name, output.type, type) ?? anyAgentProblem(shape, wanted);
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
      ? valueProblem(graph, node, shape, wanted, value, notReturned)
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
