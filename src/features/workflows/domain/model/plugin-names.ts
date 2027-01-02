// The names a plugin's shape writes, as its own files write them: a short name
// is the plugin's agent, team or shape when it has one, else core's or a
// default (ADR 0154). Another plugin's is never named.

import type { Graph, GraphNode, GraphParameter, GraphValue } from "./graph.ts";
import type { GraphProblem } from "./graph-check-problem.ts";

export type PluginOwn = {
  readonly plugin: string;
  /** The short names the plugin has. */
  readonly agents: ReadonlySet<string>;
  readonly teams: ReadonlySet<string>;
  readonly shapes: ReadonlySet<string>;
};

const TEAM = "team:";

export function resolvedNames(
  graph: Graph,
  own: PluginOwn,
): { readonly graph: Graph; readonly problems: readonly GraphProblem[] } {
  const problems: GraphProblem[] = [];
  const named = (
    name: string,
    mine: ReadonlySet<string>,
    at: string,
  ): string => {
    if (mine.has(name)) return `${own.plugin}.${name}`;
    if (name.includes(".") && !name.startsWith(`${own.plugin}.`)) {
      problems.push({
        at,
        problem: `\`${name}\` is of another plugin; name one of this plugin or of core.`,
      });
    }
    return name;
  };
  const agent = (name: string, at: string): string =>
    name.startsWith(TEAM)
      ? `${TEAM}${named(name.slice(TEAM.length), own.teams, at)}`
      : named(name, own.agents, at);

  /** The parameters that a node takes its agent from. */
  const naming = new Set<string>();
  const nodes = graph.nodes.map((node): GraphNode => {
    const at = `nodes.${node.id}`;
    if (node.kind === "workflow") {
      const shape = node.shape.startsWith("global:")
        ? node.shape
        : named(node.shape, own.shapes, `${at}.shape`);
      return { ...node, shape };
    }
    if (node.kind !== "agent") return node;
    const who = node.agent;
    if (typeof who === "string") {
      return who.startsWith("$")
        ? node
        : { ...node, agent: agent(who, `${at}.agent`) };
    }
    if ("parameter" in who) {
      naming.add(who.parameter);
      return node;
    }
    return { ...node, agent: who.map((n) => agent(n, `${at}.agent`)) };
  });
  const parameter = (p: GraphParameter): GraphParameter => {
    if (!naming.has(p.name)) return p;
    const at = `parameters.${p.name}`;
    const one = (v: GraphValue): GraphValue =>
      typeof v === "string" ? agent(v, at) : v;
    return {
      ...p,
      ...(p.default !== undefined && { default: one(p.default) }),
      ...(p.allowed && { allowed: p.allowed.map((v) => one(v) as string) }),
    };
  };
  return {
    graph: {
      ...graph,
      nodes,
      ...(graph.parameters && {
        parameters: graph.parameters.map(parameter),
      }),
    },
    problems,
  };
}
