// What a new graph must keep of the one a run used: its start, the nodes the run
// reached, what an active node was told, and, for an agent, the limits.

import {
  ForEach,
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
    if (old.result !== next.result) {
      return `The run reached this end, so its result stays \`${old.result}\`; add another end for another result.`;
    }
    return old.name === next.name
      ? undefined
      : `The run reached this end, so its name stays \`${old.name}\`; add another end for another name.`;
  }
  return undefined;
}

/** A `for_each` with its defaults written out, to compare two of them. */
function written(forEach: ForEach | undefined): string | undefined {
  if (!forEach) return undefined;
  const { over, allowFailedItems } = forEach;
  return JSON.stringify([
    "parameter" in over ? [over.parameter] : [over.node, over.output],
    ForEach.maxOf(forEach),
    ForEach.atOnceOf(forEach),
    allowFailedItems ?? false,
  ]);
}

function forEachOf(node: GraphNode): ForEach | undefined {
  return node.kind === "agent" || node.kind === "workflow"
    ? node.forEach
    : undefined;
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
  const items =
    written(forEachOf(old)) === written(forEachOf(next))
      ? []
      : ["This node is active, so its `for_each` stays as it was."];
  return [...outcomes, ...outputs, ...items];
}

/**
 * The start, and the nodes that ran, run, are held, have an arrival or are a
 * reached end.
 */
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
  // A removed start is reported as a removed node below.
  const moved =
    graph.start !== run.graph.start &&
    graph.nodes.some((n) => n.id === run.graph.start);
  const start = moved
    ? [
        {
          at: "graph",
          problem: `The run began at \`${run.graph.start}\`, so that stays the start.`,
        },
      ]
    : [];
  const nodes = run.graph.nodes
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
  return [...start, ...nodes];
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
  for (const node of graph.nodes) {
    const { id } = node;
    if (!old.nodes.some((n) => n.id === id)) continue;
    // Only a node that a loop edge enters may have `max_runs`, so leaving it
    // out of one that none enters any more raises nothing.
    const leftOut = node.kind === "end" || node.maxRuns === undefined;
    const looped = graph.edges.some(
      (e) => e.to === id && e.maxTimes !== undefined,
    );
    if (leftOut && !looped) continue;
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
