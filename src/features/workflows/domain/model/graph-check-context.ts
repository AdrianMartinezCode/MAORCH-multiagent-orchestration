// Checks 6 and 7: nodes that continue one conversation, and with it one
// worktree. Nodes of `$owner` share one too, but the server runs them one at a
// time, so they are not looked at here.

import { type AgentNode, type Graph, OWNER } from "./graph.ts";
import { atNode, type GraphProblem } from "./graph-check-problem.ts";
import type { MayNotHaveReturned } from "./graph-check-values.ts";
import { sideBySideOf } from "./graph-paths.ts";

function sameAsOf(node: AgentNode | undefined): string | undefined {
  return typeof node?.context === "object" ? node.context.sameAs : undefined;
}

function sameAsProblem(
  node: AgentNode,
  target: AgentNode | undefined,
  name: string,
  notReturned: MayNotHaveReturned,
): string | undefined {
  if (!target) {
    return `\`same_as\` names \`${name}\`, which is no node of an agent.`;
  }
  const agent = JSON.stringify(node.agent);
  if (Array.isArray(node.agent) || JSON.stringify(target.agent) !== agent) {
    return `\`same_as\` needs the same agent, fixed or by one parameter, as \`${name}\` has.`;
  }
  if (node.forEach || target.forEach) {
    return "A `for_each` node has one conversation per item, so `same_as` cannot be used with it.";
  }
  return notReturned(node.id, name)
    ? `\`same_as\` needs \`${name}\` to have always returned before; name a node that has.`
    : undefined;
}

export function contextProblems(
  graph: Graph,
  notReturned: MayNotHaveReturned,
): readonly GraphProblem[] {
  const agents = new Map(
    graph.nodes.flatMap((n) => (n.kind === "agent" ? [[n.id, n]] : [])),
  );
  const problems: GraphProblem[] = [];
  /** The nodes of each conversation, by the node it began at. */
  const conversations = new Map<string, AgentNode[]>();
  for (const node of agents.values()) {
    const name = sameAsOf(node);
    if (name !== undefined) {
      const target = agents.get(name);
      const problem = sameAsProblem(node, target, name, notReturned);
      if (problem) problems.push({ at: atNode(node.id), problem });
    }
    if (node.agent === OWNER) continue;
    const seen = new Set([node.id]);
    let first = node.id;
    for (let next = name; next !== undefined && !seen.has(next); ) {
      seen.add(next);
      first = next;
      next = sameAsOf(agents.get(next));
    }
    const nodes = conversations.get(first) ?? [];
    conversations.set(first, [...nodes, node]);
  }

  const sideBySide = sideBySideOf(graph);
  for (const nodes of conversations.values()) {
    for (const [i, node] of nodes.entries()) {
      for (const other of nodes.slice(0, i)) {
        if (!sideBySide(other.id, node.id)) continue;
        const writers = [node, other].every((n) => n.tags?.includes("writes"));
        problems.push({
          at: atNode(node.id),
          problem: writers
            ? `This node and \`${other.id}\` both write and may run side by side in one worktree; drop a \`same_as\`.`
            : `This node and \`${other.id}\` may run side by side and share a conversation; drop a \`same_as\`.`,
        });
      }
    }
  }
  return problems;
}
