// Check 1, and the names of a graph: reserved ones and ones used twice.

import {
  type Graph,
  type GraphNode,
  OWNER,
  RESERVED_OUTCOMES,
} from "./graph.ts";
import {
  atEdge,
  atNode,
  atParameter,
  type GraphProblem,
} from "./graph-check-problem.ts";
import { isParameterName } from "./template.ts";

const reserved: readonly string[] = RESERVED_OUTCOMES;

/** The names that come a second time, each once. */
function repeated(names: readonly string[]): readonly string[] {
  return [...new Set(names.filter((name, i) => names.indexOf(name) !== i))];
}

function nodeNameProblems(node: GraphNode): readonly string[] {
  const problems: string[] = [];
  if (node.id === "" || node.id.startsWith("$")) {
    problems.push(`The id \`${node.id}\` is reserved; choose another.`);
  }
  if (node.kind === "end") {
    const outputs = node.outputs?.map((o) => o.name) ?? [];
    for (const name of repeated(outputs)) {
      problems.push(`The output \`${name}\` is declared twice; keep one.`);
    }
    return problems;
  }
  for (const name of node.outcomes.filter((o) => reserved.includes(o))) {
    problems.push(`The outcome \`${name}\` is a reserved name; rename it.`);
  }
  for (const name of repeated(node.outcomes)) {
    problems.push(`The outcome \`${name}\` is listed twice; keep one.`);
  }
  const outputs = node.kind === "human" ? [] : (node.outputs ?? []);
  for (const name of repeated(outputs.map((o) => o.name))) {
    problems.push(`The output \`${name}\` is declared twice; keep one.`);
  }
  return problems;
}

function nodeProblems(graph: Graph): readonly GraphProblem[] {
  const problems: GraphProblem[] = [];
  const ids = graph.nodes.map((n) => n.id);
  if (!ids.includes(graph.start)) {
    problems.push({
      at: "graph",
      problem: `\`start\` names \`${graph.start}\`, which is no node; name one of the nodes.`,
    });
  }
  if (!graph.nodes.some((n) => n.kind === "end")) {
    problems.push({
      at: "graph",
      problem: "The graph has no `end`; add a node of kind `end`.",
    });
  }
  for (const id of repeated(ids)) {
    problems.push({
      at: atNode(id),
      problem: `Two nodes have the id \`${id}\`; give each its own.`,
    });
  }
  const ends = new Set<string>();
  for (const node of graph.nodes) {
    for (const problem of nodeNameProblems(node)) {
      problems.push({ at: atNode(node.id), problem });
    }
    if (node.kind !== "end") continue;
    if (ends.has(node.name)) {
      problems.push({
        at: atNode(node.id),
        problem: `Another \`end\` is already named \`${node.name}\`; give this one its own name.`,
      });
    }
    ends.add(node.name);
  }
  return problems;
}

function edgeProblems(graph: Graph): readonly GraphProblem[] {
  const problems: GraphProblem[] = [];
  const nodes = new Map(graph.nodes.map((n) => [n.id, n]));
  const drawn = new Set<string>();
  for (const edge of graph.edges) {
    const report = (problem: string) =>
      problems.push({ at: atEdge(edge), problem });
    const from = nodes.get(edge.from);
    if (!from) report(`No node is named \`${edge.from}\`; fix \`from\`.`);
    if (!nodes.has(edge.to) && edge.to !== OWNER) {
      report(`No node is named \`${edge.to}\`; fix \`to\` or add the node.`);
    }
    if (from?.kind === "end") {
      report("An `end` node has no outcomes; remove this edge.");
    } else if (
      from &&
      !reserved.includes(edge.on) &&
      !from.outcomes.includes(edge.on)
    ) {
      report(
        `\`${edge.on}\` is not an outcome of \`${edge.from}\`; use one of its outcomes, or add it to them.`,
      );
    }
    const key = JSON.stringify([edge.from, edge.on, edge.to]);
    if (drawn.has(key)) report("This edge is drawn twice; keep one.");
    drawn.add(key);
  }
  return problems;
}

function declaredProblems(graph: Graph): readonly GraphProblem[] {
  const parameters = graph.parameters?.map((p) => p.name) ?? [];
  const documents = graph.documents?.map((d) => d.name) ?? [];
  return [
    ...repeated(parameters).map((name) => ({
      at: atParameter(name),
      problem: `The parameter \`${name}\` is declared twice; keep one.`,
    })),
    ...parameters
      .filter((name) => !isParameterName(name))
      .map((name) => ({
        at: atParameter(name),
        problem: `\`${name}\` cannot be a parameter name; use letters, digits, \`_\` and \`-\`, not starting with a digit.`,
      })),
    ...repeated(documents).map((name) => ({
      at: "graph",
      problem: `Two documents are named \`${name}\`; give each its own name.`,
    })),
  ];
}

export function structureProblems(graph: Graph): readonly GraphProblem[] {
  return [
    ...nodeProblems(graph),
    ...edgeProblems(graph),
    ...declaredProblems(graph),
  ];
}
