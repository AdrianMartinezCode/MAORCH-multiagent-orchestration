// What `list-runs` and `get-run` answer about runs
// (docs/plan/workflow-graphs/w4-engine.md, "Use cases"): the record by which
// what was executed is checked later. Items count from 1, as `decide-node` has
// them. Nothing is cut.

import type { Caller } from "../../../../core/shared/caller.ts";
import type { Attempt, AttemptKey } from "./attempt.ts";
import type { GraphValue } from "./graph.ts";
import { loopEdges } from "./graph-paths.ts";
import type { GraphRevision } from "./graph-revision.ts";
import type {
  DroppedJoin,
  EdgeCount,
  Execution,
  RunResult,
  RunValues,
  WorkflowRun,
} from "./run.ts";
import { inputsOf } from "./run-inputs.ts";
import { treeCostUsd } from "./run-tree.ts";
import type { ShapeVersionRef } from "./shape.ts";
import type { RunMade, RunStatus, RunSummary } from "./stored-run.ts";

/** A step of a run: where an attempt belongs. */
export type StepRef = {
  readonly run: string;
  readonly step: string;
  readonly execution: number;
  readonly item?: number;
  readonly try: number;
};

/** Whom a step that has not ended waits for. */
export type WaitsFor =
  | "agent"
  | "owner"
  | "human"
  | "caller"
  | "run"
  | "engine";

export type StepNow = Omit<StepRef, "run"> & {
  readonly state: "waiting" | "running" | "held";
  readonly for: WaitsFor;
  /** The agent that works, the owner, or the nested run. */
  readonly who?: string;
  readonly reason?: string;
};

export type RunEntry = {
  readonly id: string;
  readonly workflow: string;
  readonly status: RunStatus;
  readonly result?: RunResult;
  readonly owner: { readonly agent: string; readonly task: string };
  /** The shape it runs, and how it was come by. */
  readonly shape: ShapeVersionRef;
  readonly made: RunMade;
  /** The shape it was adapted from. */
  readonly madeFrom?: ShapeVersionRef;
  /** The step that a nested run carries out. */
  readonly parent?: StepRef;
  readonly startedAt: string;
  readonly endedAt?: string;
  readonly budgetUsd?: number;
  /** By now, with what runs and what is nested. */
  readonly spentUsd: number;
  /** What runs or waits. */
  readonly now: readonly StepNow[];
  /** Why its stored state cannot be read; `now` is then empty. */
  readonly unreadable?: string;
};

export type RunList = {
  /** The newest first. */
  readonly runs: readonly RunEntry[];
  /** How many more match, past the limit. */
  readonly more: number;
};

export type AttemptRecord = Omit<Attempt, "runId" | "node" | "item"> & {
  readonly step: string;
  readonly item?: number;
};

/** How many runs an agent has owned, by how it came by their shape. */
export type AgentWorkflowUse = {
  readonly agent: string;
  readonly used: number;
  readonly adapted: number;
  readonly drawn: number;
  /** Persistent shapes whose latest version is the agent's. */
  readonly kept: number;
};

export type EndResult = {
  readonly end: string;
  readonly result: RunResult;
  readonly outputs: readonly {
    readonly name: string;
    readonly value?: GraphValue;
  }[];
};

export type RunRecord = RunEntry & {
  /** Present when the server started it, not its owner. */
  readonly startedBy?: "server";
  /** What the run started with, by name, as of the last revision. */
  readonly parameters: RunValues;
  /** Every graph it had, the first one first. */
  readonly revisions: readonly (Omit<GraphRevision, "runId"> & {
    /** The graph as its shape file has it. */
    readonly json: Readonly<Record<string, unknown>>;
  })[];
  /** In the order they were made. */
  readonly attempts: readonly AttemptRecord[];
  /** Where the run went, as the domain has it. */
  readonly executions: readonly Execution[];
  /** The executions that count toward the cap, retries with them, and the cap. */
  readonly used: { readonly executions: number; readonly most: number };
  /** The loop edges taken, with their count. */
  readonly loops: readonly EdgeCount[];
  readonly dropped: readonly DroppedJoin[];
  readonly cutShort?: "cap" | "owner";
  /** Every run nested in it, at any level. */
  readonly nested: readonly Omit<RunEntry, "now">[];
  /** The ends reached, with their outputs. */
  readonly ends: readonly EndResult[];
};

/** A record as it is sent: each graph as its shape file has it. */
export function sentRecord({ revisions, ...run }: RunRecord) {
  return {
    ...run,
    revisions: revisions.map(({ graph: _, json, ...revision }) => ({
      ...revision,
      graph: json,
    })),
  };
}

export type SentRunRecord = ReturnType<typeof sentRecord>;

/**
 * The owner's agent in its task, the agents and sessions that the task and
 * those above it came from, and the human.
 */
export function mayViewRun(
  by: Caller,
  task: string | undefined,
  run: Pick<RunSummary, "ownerAgent" | "ownerTask">,
  requesters: readonly string[],
): boolean {
  if (by === "human" || requesters.includes(by)) return true;
  return by === run.ownerAgent && task === run.ownerTask;
}

export function stepRef({
  runId,
  node,
  execution,
  item,
  try: tried,
}: AttemptKey): StepRef {
  return {
    run: runId,
    step: node,
    execution,
    ...(item !== undefined && { item: item + 1 }),
    try: tried,
  };
}

export function attemptRecord(attempt: Attempt): AttemptRecord {
  const { runId: _, node, item, ...rest } = attempt;
  return {
    step: node,
    ...(item !== undefined && { item: item + 1 }),
    ...rest,
  };
}

/** How often each loop edge of the graph was taken. */
export function loopCounts({
  graph,
  counts,
}: WorkflowRun): readonly EdgeCount[] {
  const loops = loopEdges(graph);
  return counts.filter((count) =>
    loops.some(
      (e) => e.from === count.from && e.to === count.to && e.on === count.on,
    ),
  );
}

/** The ends a run reached and what each returns. */
export function endResults(state: WorkflowRun): readonly EndResult[] {
  return state.graph.nodes.flatMap((node) => {
    if (node.kind !== "end" || !state.ends.includes(node.id)) return [];
    const outputs = inputsOf(state, node).flatMap((input) => {
      if (!("entries" in input)) return [];
      const value = input.entries.at(-1)?.value;
      return [{ name: input.name, ...(value !== undefined && { value }) }];
    });
    return [{ end: node.name, result: node.result, outputs }];
  });
}

/** What is read of the world about a step that has not ended. */
export type StepWorld = {
  task(taskId: string): {
    readonly agent: string;
    readonly question?: string;
  } | null;
  askedOf(questionId: string): "human" | "caller";
};

function waitsFor(
  attempt: Attempt,
  state: WorkflowRun,
  owner: string,
  world: StepWorld,
): Pick<StepNow, "for" | "who" | "reason"> {
  const { by, node, item, execution, reason } = attempt;
  const why = reason === undefined ? {} : { reason };
  if (attempt.state === "waiting") return { for: "engine", ...why };
  if (attempt.state === "held" || by?.kind === "message") {
    return { for: "owner", who: owner, ...why };
  }
  if (by?.kind === "question") return { for: world.askedOf(by.id), ...why };
  if (by?.kind === "run") return { for: "run", who: by.id, ...why };
  const task = by && world.task(by.id);
  const found = state.executions.find(
    (e) => e.node === node && e.number === execution,
  );
  const standing = item === undefined ? found : found?.items?.[item];
  // Its agent asked something, which the owner answers.
  if (standing?.heldFor === "answer") {
    const asked = task?.question;
    return {
      for: "owner",
      who: owner,
      ...(asked === undefined ? why : { reason: asked }),
    };
  }
  return { for: "agent", ...(task && { who: task.agent }), ...why };
}

/** What a run is, and what of it runs or waits; `state` when it reads. */
export function runEntry(
  summary: RunSummary,
  state: WorkflowRun | undefined,
  runs: { attempts(runId: string): readonly Attempt[] },
  world: StepWorld & {
    workflow(shape: ShapeVersionRef): string;
    costUsd(taskId: string): number | undefined;
  },
): RunEntry {
  const { id, status, result, parent, startedAt, endedAt, budgetUsd } = summary;
  const { ownerAgent: agent, ownerTask: task } = summary;
  return {
    id,
    workflow: world.workflow(summary.shape),
    status,
    ...(result !== undefined && { result }),
    owner: { agent, task },
    shape: summary.shape,
    made: summary.made,
    ...(summary.madeFrom && { madeFrom: summary.madeFrom }),
    ...(parent && { parent: stepRef(parent) }),
    startedAt,
    ...(endedAt !== undefined && { endedAt }),
    ...(budgetUsd !== undefined && { budgetUsd }),
    spentUsd: treeCostUsd(
      id,
      (run) => runs.attempts(run),
      (taskId) => world.costUsd(taskId),
    ),
    now: state ? stepsNow(state, runs.attempts(id), agent, world) : [],
  };
}

/** The steps of a run that run or wait. */
export function stepsNow(
  state: WorkflowRun,
  attempts: readonly Attempt[],
  owner: string,
  world: StepWorld,
): readonly StepNow[] {
  return attempts.flatMap((attempt) => {
    if (attempt.state === "ended") return [];
    const { run: _, ...ref } = stepRef(attempt);
    return [
      {
        ...ref,
        state: attempt.state,
        ...waitsFor(attempt, state, owner, world),
      },
    ];
  });
}
