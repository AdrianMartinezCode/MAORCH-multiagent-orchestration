// The state of a run of a workflow graph
// (docs/plan/workflow-graphs/semantics.md): plain data that every step copies.

import { InvalidRunStepError } from "../errors/invalid-run-step.error.ts";
import { GRAPH_CAPS, type Graph, type GraphValue } from "./graph.ts";
import { forwardReach } from "./graph-paths.ts";

export type RunValues = Readonly<Record<string, GraphValue>>;

/** An edge was taken, or the run began, and its target has not started. */
export type Arrival = {
  readonly to: string;
  /** Absent for the arrival that begins the run. */
  readonly from?: string;
  /** It came by a loop edge. */
  readonly loop: boolean;
};

/** A branch turned away: `from` ended and can no longer lead to `at`. */
export type Mark = {
  readonly at: string;
  readonly from: string;
  /**
   * The node whose run removes the mark: the join whose drop made it, or the
   * node that a new round found to have taken the work.
   */
  readonly via?: string;
};

/** An edge an execution took: where the run went. */
export type TakenEdge = { readonly to: string; readonly on: string };

/** What a held execution waits for. */
export type HoldReason = "owner" | "answer" | "approval";

/** One item of a `for_each`. */
export type RunItem = {
  readonly item: GraphValue;
  readonly state: "waiting" | "running" | "held" | "ended";
  /** Only while `held`. */
  readonly heldFor?: HoldReason;
  readonly outcome?: string;
  readonly outputs?: RunValues;
  readonly error?: string;
  /** How often it ran; 0 while it never started. */
  readonly runs: number;
  /**
   * Waits only for a free place, its run already counted: released, or to run
   * again by its owner's choice.
   */
  readonly queued?: "resume" | "again";
};

export type Execution = {
  readonly node: string;
  /** 1 for the node's first execution. */
  readonly number: number;
  /** The nodes whose arrivals started it; none for the one that began the run. */
  readonly arrivedFrom: readonly string[];
  readonly state: "running" | "held" | "ended";
  /** Only while `held`. */
  readonly heldFor?: HoldReason;
  readonly outcome?: string;
  readonly outputs?: RunValues;
  readonly error?: string;
  /**
   * Set when the execution ends: by its outcome, `error`, `exhausted`,
   * `unchanged` or the owner's choice. Empty when it took none.
   */
  readonly took?: readonly TakenEdge[];
  /** Of a `for_each` node that was given its list, in the order of the list. */
  readonly items?: readonly RunItem[];
  /** The items past `max` or the cap on executions, which never run. */
  readonly leftOut?: readonly GraphValue[];
};

export type EdgeCount = {
  readonly from: string;
  readonly to: string;
  readonly on: string;
  readonly times: number;
};

/** A `join: all` that dropped its arrivals, which the owner is told. */
export type DroppedJoin = {
  readonly at: string;
  readonly arrivedFrom: readonly string[];
  readonly turnedAway: readonly string[];
};

export type RunResult = "success" | "failed" | "stopped";

export type WorkflowRun = {
  readonly graph: Graph;
  readonly parameters: RunValues;
  /** The parameters that an agent wrote, in the run that started this one. */
  readonly dataParameters: readonly string[];
  /** 0 at the start, one more with each revision of the graph. */
  readonly revision: number;
  readonly arrivals: readonly Arrival[];
  readonly marks: readonly Mark[];
  /** In the order they started. End nodes have none. */
  readonly executions: readonly Execution[];
  readonly counts: readonly EdgeCount[];
  /** Ids of the end nodes reached. */
  readonly ends: readonly string[];
  readonly dropped: readonly DroppedJoin[];
  /**
   * Why the run was cut short: the cap left items of a `for_each` out, or its
   * owner ended it. What the cap holds back now is read from the arrivals.
   */
  readonly stopped?: "cap" | "owner";
  /** Retries, which count toward the cap and are no executions of the run. */
  readonly countedElsewhere: number;
  /** Set while the engine moves a run of a tree; never stored. */
  readonly tree?: TreeCount;
};

/** What the other runs of its tree used, and the cap of the outermost one. */
export type TreeCount = { readonly elsewhere: number; readonly cap: number };

/** The executions that run or are held: both still move. */
export function activeExecutions(run: WorkflowRun): readonly Execution[] {
  return run.executions.filter((e) => e.state !== "ended");
}

/** Those that returned: ended, or held with the outputs they gave. */
export function returnedExecutions(run: WorkflowRun): readonly Execution[] {
  return run.executions.filter(
    (e) => e.state === "ended" || e.outputs !== undefined,
  );
}

export function outputValue(
  execution: Execution | undefined,
  name: string,
): GraphValue | undefined {
  const outputs = execution?.outputs;
  return outputs && Object.hasOwn(outputs, name) ? outputs[name] : undefined;
}

export function runsOf(run: WorkflowRun, node: string): number {
  return run.executions.filter((e) => e.node === node).length;
}

/** R(from, to): the same node, or `to` is reached by forward edges. */
export function leadsTo(graph: Graph, from: string, to: string): boolean {
  return from === to || forwardReach(graph, from).has(to);
}

/** Whether the node `id` of `graph` is a `join: all`. */
export function joinsAll(graph: Graph, id: string): boolean {
  const node = graph.nodes.find((n) => n.id === id);
  return node !== undefined && node.kind !== "end" && node.join === "all";
}

export function maxExecutionsOf(graph: Graph): number {
  const own = graph.limits?.maxExecutions ?? GRAPH_CAPS.executions;
  return Math.min(own, GRAPH_CAPS.executions);
}

/** Items of its `for_each` ran, and all of them failed. */
export function everyItemFailed({ items = [] }: Execution): boolean {
  return items.length > 0 && items.every((i) => i.error !== undefined);
}

/** The engine raises the count of the executions that the run does not hold. */
export function countExecutions(run: WorkflowRun, count: number): WorkflowRun {
  if (!Number.isInteger(count) || count < 1) {
    throw new InvalidRunStepError(`${count} is not a number of executions`);
  }
  return { ...run, countedElsewhere: run.countedElsewhere + count };
}

/**
 * What counts toward the cap: every execution, every run of an item, and those
 * counted elsewhere.
 */
export function executionsUsed(run: WorkflowRun): number {
  return run.executions
    .flatMap((e) => e.items ?? [])
    .reduce(
      (sum, item) => sum + item.runs,
      run.executions.length + run.countedElsewhere,
    );
}

/** The cap of the whole tree, or of the run alone. */
export function capOf(run: WorkflowRun): number {
  return run.tree?.cap ?? maxExecutionsOf(run.graph);
}

/** How many more executions its own cap and that of its tree let start. */
export function executionsLeft(run: WorkflowRun): number {
  const used = executionsUsed(run);
  const own = maxExecutionsOf(run.graph) - used;
  const { tree } = run;
  return tree ? Math.min(own, tree.cap - tree.elsewhere - used) : own;
}

/** Whether the cap on executions lets no further one start. */
export function atCap(run: WorkflowRun): boolean {
  return executionsLeft(run) <= 0;
}

export function maxRunsOf(graph: Graph, node: string): number {
  const found = graph.nodes.find((n) => n.id === node);
  const own = found?.kind === "end" ? undefined : found?.maxRuns;
  return Math.min(own ?? GRAPH_CAPS.maxRuns, GRAPH_CAPS.maxRuns);
}

/** The run with `execution` in the place of the one with its node and number. */
export function withExecution(
  run: WorkflowRun,
  execution: Execution,
): WorkflowRun {
  const executions = run.executions.map((e) =>
    e.node === execution.node && e.number === execution.number ? execution : e,
  );
  return { ...run, executions };
}
