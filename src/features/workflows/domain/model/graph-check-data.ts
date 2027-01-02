// Checks 5 and 9: what a node is given and who does it.

import {
  type Graph,
  type GraphInput,
  type GraphNode,
  OWNER,
  type ValueType,
} from "./graph.ts";
import { effortParameters } from "./graph-check-nested.ts";
import {
  atNode,
  atParameter,
  type GraphProblem,
  type KnownParts,
} from "./graph-check-problem.ts";
import {
  EFFORT_LIST,
  fits,
  isEffort,
  isOneOf,
  type MayNotHaveReturned,
  outputOf,
  parameterOf,
  tooShort,
} from "./graph-check-values.ts";
import {
  templateProblems,
  templateReferences,
  withoutItemReferences,
} from "./template.ts";

function parameterProblems(
  graph: Graph,
  known: KnownParts,
): readonly GraphProblem[] {
  const efforts = effortParameters(graph, known.shapes);
  return (graph.parameters ?? []).flatMap((p) => {
    const problems: string[] = [];
    const allowed = p.allowed;
    const effort = efforts.includes(p.name);
    if (allowed?.some((value) => !fits(value, p.type))) {
      problems.push(`Every allowed value must be of type ${p.type}.`);
    } else if (effort && allowed?.some((value) => !isEffort(value))) {
      problems.push(
        `Every allowed value chooses an effort; use only ${EFFORT_LIST}.`,
      );
    }
    const least = p.minItems;
    if (least !== undefined) {
      if (p.type !== "list") {
        problems.push("`min_items` is only for a list parameter; remove it.");
      } else if (!Number.isInteger(least) || least < 1) {
        problems.push("`min_items` is a whole number from 1; change it.");
      }
    }
    if (p.default !== undefined) {
      if (!fits(p.default, p.type)) {
        problems.push(`The default is not of type ${p.type}; change it.`);
      } else if (tooShort(p.default, least)) {
        problems.push(
          `The default has fewer items than \`min_items\` (${least}); add items or lower it.`,
        );
      } else if (effort && !isEffort(p.default)) {
        problems.push(
          `The default chooses an effort; use one of ${EFFORT_LIST}.`,
        );
      } else if (allowed && !isOneOf(p.default, allowed)) {
        problems.push("The default is not among `allowed`; use one of them.");
      }
    }
    return problems.map((problem) => ({ at: atParameter(p.name), problem }));
  });
}

/** Why a parameter cannot be used where `type` is needed. */
function parameterUseProblem(
  graph: Graph,
  name: string,
  type: ValueType,
): string | undefined {
  const parameter = parameterOf(graph, name);
  if (!parameter) {
    return `The parameter \`${name}\` is not declared; add it to \`parameters\`.`;
  }
  return parameter.type === type
    ? undefined
    : `The parameter \`${name}\` is ${parameter.type}, and this needs ${type}.`;
}

function agentProblems(
  graph: Graph,
  node: GraphNode,
  known: KnownParts,
): readonly (string | undefined)[] {
  if (node.kind !== "agent") return [];
  const { agent, effort } = node;
  const problems: (string | undefined)[] = [];
  if (typeof effort === "object") {
    problems.push(parameterUseProblem(graph, effort.parameter, "text"));
  }
  if (typeof agent === "object" && "parameter" in agent) {
    return [...problems, parameterUseProblem(graph, agent.parameter, "text")];
  }
  const names = typeof agent === "string" ? [agent] : agent;
  if (names.length === 0) {
    problems.push("The list of agents is empty; name at least one.");
  }
  const exist = [OWNER, ...known.agents, ...known.teams];
  for (const name of names.filter((n) => !exist.includes(n))) {
    problems.push(
      `No agent or team is named \`${name}\`; use one that exists.`,
    );
  }
  return problems;
}

/** A text that an agent reads: only parameters go in braces. */
function textProblems(
  graph: Graph,
  where: string,
  names: string,
  text: string,
): readonly string[] {
  return [
    ...templateProblems(text).map(
      (problem) =>
        `In the ${where}, ${problem}; name a parameter, and pass results as \`inputs\`.`,
    ),
    ...templateReferences(text)
      .filter((name) => !parameterOf(graph, name))
      .map(
        (name) =>
          `The ${names} \`{{${name}}}\`, which is no parameter; declare it, or pass a result as an input.`,
      ),
  ];
}

function instructionProblems(graph: Graph, node: GraphNode): readonly string[] {
  if (node.kind !== "agent" && node.kind !== "human") return [];
  const acceptance = node.kind === "agent" ? (node.acceptance ?? "") : "";
  const ofItems = node.kind === "agent" && node.forEach !== undefined;
  const read = (text: string) => (ofItems ? withoutItemReferences(text) : text);
  return [
    ...textProblems(
      graph,
      "instructions",
      "instructions name",
      read(node.instructions),
    ),
    ...textProblems(
      graph,
      "acceptance criteria",
      "acceptance criteria name",
      read(acceptance),
    ),
  ];
}

function inputProblems(
  graph: Graph,
  node: GraphNode,
  notReturned: MayNotHaveReturned,
): readonly (string | undefined)[] {
  const inputs: readonly GraphInput[] =
    (node.kind === "end" ? node.outputs : node.inputs) ?? [];
  return inputs.map((input) => {
    const name = `\`${input.node}.${input.output}\``;
    if (!outputOf(graph, input)) {
      return `The input ${name} names no output of a node; fix its \`node\` or \`output\`.`;
    }
    return !input.optional && notReturned(node.id, input.node)
      ? `\`${input.node}\` may not have returned when the input ${name} is read; mark it \`optional\`.`
      : undefined;
  });
}

function forEachProblems(
  graph: Graph,
  node: GraphNode,
  notReturned: MayNotHaveReturned,
): readonly (string | undefined)[] {
  if (node.kind !== "agent" && node.kind !== "workflow") return [];
  const over = node.forEach?.over;
  if (!over) return [];
  if ("parameter" in over) {
    return [parameterUseProblem(graph, over.parameter, "list")];
  }
  const name = `\`${over.node}.${over.output}\``;
  if (outputOf(graph, over)?.type !== "list") {
    return [`\`for_each\` runs over a list, and ${name} is no list output.`];
  }
  return notReturned(node.id, over.node)
    ? [
        `\`for_each\` needs ${name}, and \`${over.node}\` may not have returned by then.`,
      ]
    : [];
}

function documentProblems(graph: Graph, node: GraphNode): readonly string[] {
  if (node.kind !== "agent" && node.kind !== "human") return [];
  return (node.documents ?? [])
    .filter((name) => !graph.documents?.some((d) => d.name === name))
    .map(
      (name) =>
        `The graph has no document \`${name}\`; add it to \`documents\`.`,
    );
}

export function dataProblems(
  graph: Graph,
  known: KnownParts,
  notReturned: MayNotHaveReturned,
): readonly GraphProblem[] {
  const ofNodes = graph.nodes.flatMap((node) =>
    [
      ...agentProblems(graph, node, known),
      ...instructionProblems(graph, node),
      ...inputProblems(graph, node, notReturned),
      ...forEachProblems(graph, node, notReturned),
      ...documentProblems(graph, node),
    ].flatMap((problem) => (problem ? [{ at: atNode(node.id), problem }] : [])),
  );
  return [...parameterProblems(graph, known), ...ofNodes];
}
