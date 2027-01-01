// What a new graph must keep of the one a run used: the nodes the run reached,
// what an active node was told, and, for an agent, the limits.

import {
  GRAPH_CAPS,
  type Graph,
  type GraphEdge,
  type GraphNode,
} from "./graph.ts";
import { atEdge, atNode, type GraphProblem } from "./graph-check-problem.ts";
import {
  activeExecutions,
  maxExecutionsOf,
  maxRunsOf,
  type WorkflowRun,
} from "./run.ts";

/** What of a node the run has used, so that it stays as it was. */
function identityProblem(
  old: GraphNode,
  next: GraphNode,
  reached: boolean,
): string | undefined {
  if (old.kind !== next.kind) {
    return `The run has used this node, so it stays of kind \`${old.kind}\`; give the new one another id.`;
  }
  if (old.kind === "agent" && next.kind === "agent") {
    return JSON.stringify(old.agent) === JSON.stringify(next.agent)
      ? undefined
      : "The run has used this node, so its `agent` stays as it was; add a node with another id for another agent.";
  }
  if (old.kind === "workflow" && next.kind === "workflow") {
    return old.shape === next.shape
      ? undefined
      : `The run has used this node, so its \`shape\` stays \`${old.shape}\`; add a node with another id for another shape.`;
  }
  if (old.kind === "end" && next.kind === "end" && reached) {
    return old.result === next.result
      ? undefined
      : `The run reached this end, so its result stays \`${old.result}\`; add another end for another result.`;
  }
  return undefined;
}

/** What the agent of an active node was told that it may return. */
function toldProblems(old: GraphNode, next: GraphNode): readonly string[] {
  if (old.kind === "end" || next.kind === "end") return [];
  const outcomes = old.outcomes
    .filter((outcome) => !next.outcomes.includes(outcome))
    .map(
      (outcome) =>
        `This node is active and was told it may return the outcome \`${outcome}\`; keep it.`,
    );
  const now = next.kind === "human" ? [] : (next.outputs ?? []);
  const outputs = (old.kind === "human" ? [] : (old.outputs ?? []))
    .filter((o) => !now.some((n) => n.name === o.name && n.type === o.type))
    .map(
      (o) =>
        `This node is active and was told to return the output \`${o.name}\` of type ${o.type}; keep it.`,
    );
  return [...outcomes, ...outputs];
}

/** The nodes that ran, run, are held, have an arrival or are a reached end. */
export function keptProblems(
  run: WorkflowRun,
  graph: Graph,
): readonly GraphProblem[] {
  const used = new Set([
    ...run.executions.map((e) => e.node),
    ...run.arrivals.map((a) => a.to),
    ...run.ends,
  ]);
  const active = new Set(activeExecutions(run).map((e) => e.node));
  return run.graph.nodes
    .filter((old) => used.has(old.id))
    .flatMap((old) => {
      const at = atNode(old.id);
      const next = graph.nodes.find((n) => n.id === old.id);
      if (!next) {
        const problem =
          "The run has used this node, so it cannot be removed; keep it in the graph.";
        return [{ at, problem }];
      }
      const changed = identityProblem(old, next, run.ends.includes(old.id));
      if (changed) return [{ at, problem: changed }];
      if (!active.has(old.id)) return [];
      return toldProblems(old, next).map((problem) => ({ at, problem }));
    });
}

function raised(limit: string, from: number, to: number): string {
  return `An agent cannot raise \`${limit}\` from ${from} to ${to}; keep it at ${from} or less, or ask the human to revise.`;
}

/** The highest `max_times` of each edge, by what an edge is counted by. */
function mostTimes(edges: readonly GraphEdge[]) {
  const most = new Map<string, { edge: GraphEdge; times: number }>();
  for (const edge of edges) {
    const key = JSON.stringify([edge.from, edge.to, edge.on]);
    const times = Math.min(
      edge.maxTimes ?? GRAPH_CAPS.maxTimes,
      GRAPH_CAPS.maxTimes,
    );
    if (times > (most.get(key)?.times ?? 0)) most.set(key, { edge, times });
  }
  return most;
}

/** The limits that `graph` raises over `old`. An absent limit is its cap. */
export function raisedProblems(
  old: Graph,
  graph: Graph,
): readonly GraphProblem[] {
  const problems: GraphProblem[] = [];
  const most = maxExecutionsOf(old);
  const executions = maxExecutionsOf(graph);
  if (executions > most) {
    const problem = raised("max_executions", most, executions);
    problems.push({ at: "graph", problem });
  }
  for (const { id } of graph.nodes) {
    if (!old.nodes.some((n) => n.id === id)) continue;
    const from = maxRunsOf(old, id);
    const to = maxRunsOf(graph, id);
    if (to <= from) continue;
    problems.push({ at: atNode(id), problem: raised("max_runs", from, to) });
  }
  const before = mostTimes(old.edges);
  for (const [key, { edge, times }] of mostTimes(graph.edges)) {
    const from = before.get(key)?.times;
    if (from === undefined || times <= from) continue;
    const problem = raised("max_times", from, times);
    problems.push({ at: atEdge(edge), problem });
  }
  return problems;
}
