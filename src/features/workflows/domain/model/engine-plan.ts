// What the engine read of the world, what it wants written and sent, and the
// draft in which the rules of a step build that plan. All of it is pure.

import type { TaskState } from "../../../../core/task/domain/model/task-state.ts";
import type { Attempt, AttemptKey } from "./attempt.ts";
import type { Nestable, NestedSeen } from "./engine-nested-step.ts";
import { GraphNode, OWNER } from "./graph.ts";
import type { HumanQuestion } from "./human-question.ts";
import {
  droppedMessage,
  type HeldReason,
  heldMessage,
  type RunRef,
} from "./owner-messages.ts";
import type { HoldReason, RunResult, WorkflowRun } from "./run.ts";
import { holdNode, releaseNode } from "./run-hold.ts";
import { missingInputs } from "./run-inputs.ts";
import { holdItem, releaseItem } from "./run-item-steps.ts";
import { startDue } from "./run-start.ts";
import type { TimeLimit } from "./run-tree.ts";
import type { RunStatus, StoredRun } from "./stored-run.ts";

export type OwnerSeen = {
  readonly agent: string;
  readonly state: TaskState;
  readonly thread: string;
  readonly leftUsd?: number;
  readonly tainted: boolean;
  /** Committed turns of its thread. */
  readonly turns: number;
};

/** What the engine reads of the owner to know whether it is due to act. */
export type OwnerWait = {
  /**
   * Nothing is queued, and it waits for no person, subtask of its own or hold
   * of another feature. The tasks of its runs' steps do not count.
   */
  readonly quiet: boolean;
  /** Another open run of its task has work that goes on. */
  readonly othersWork: boolean;
  /** The agent of a step of an open run of its task asks it something. */
  readonly asked: boolean;
  /** Whether a `human` step asks the caller of the task, not the human. */
  readonly askCaller: boolean;
  /** The step of its own that runs in another run of its task. */
  readonly otherStep?: { readonly run: string; readonly step: string };
  /** The open question of a step of another run of its task. */
  readonly otherQuestion?: { readonly run: string; readonly step: string };
  /** Its own `ask_human` or `input-required` waits for an answer. */
  readonly ownAsk?: true;
};

export type QuestionSeen =
  | { readonly status: "open" }
  | { readonly status: "answered"; readonly answer: string }
  /** Closed without an answer. */
  | { readonly status: "dismissed" };

/** A node's task, with what its thread does. */
export type TaskSeen = {
  readonly state: TaskState;
  readonly result?: string;
  readonly error?: string;
  readonly question?: string;
  readonly costUsd: number;
  readonly tainted: boolean;
  readonly agent: string;
  readonly thread: string;
  readonly budgetUsd?: number;
  readonly spent?: boolean;
  readonly heldElsewhere?: boolean;
  readonly quiet: boolean;
  readonly openSubtasks: boolean;
  readonly waitsOnHuman?: boolean;
  /** The task has an open run of its own. */
  readonly ownRuns: boolean;
  readonly lastWords: string;
};

export type EngineView = {
  readonly run: StoredRun;
  /** The name of the run's shape. */
  readonly workflow: string;
  readonly attempts: readonly Attempt[];
  readonly owner: OwnerSeen | null;
  /** By task id, of the attempts that have not ended. */
  readonly tasks: ReadonlyMap<string, TaskSeen>;
  readonly wait: OwnerWait;
  /** By the id of the question, of the attempts that run with one. */
  readonly questions: ReadonlyMap<string, QuestionSeen>;
  readonly nesting: Nesting;
  readonly now: number;
};

/** What the engine reads of the runs around this one. */
export type Nesting = {
  /** Set for a nested run. */
  readonly above?: {
    /** The run or the step that it carries out is over. */
    readonly over: boolean;
    /** The outermost run, and its step that this run is in. */
    readonly outer: {
      readonly workflow: string;
      readonly run: string;
      readonly step: string;
      readonly item?: number;
    };
    /** The hours of the runs above that are over first. */
    readonly deadline?: TimeLimit;
  };
  /** By the `shape` a `workflow` node of this run names. */
  readonly shapes: ReadonlyMap<string, Nestable>;
  /** By run id, of the nested runs of attempts that have not ended. */
  readonly below: ReadonlyMap<string, NestedSeen>;
};

export type Effect =
  | { readonly kind: "tell"; readonly body: string }
  /** The brief of a step of the owner; its message carries the attempt out. */
  | {
      readonly kind: "step";
      readonly attempt: Attempt;
      readonly body: string;
    }
  | {
      readonly kind: "remind";
      readonly thread: string;
      readonly agent: string;
      readonly body: string;
    }
  | {
      readonly kind: "cancel";
      readonly taskId: string;
      readonly reason: string;
    }
  | { readonly kind: "taint-owner" }
  /** The question of a `human` step; its id carries the attempt out. */
  | {
      readonly kind: "ask";
      readonly attempt: Attempt;
      readonly to: "human" | "caller";
      readonly question: HumanQuestion;
    }
  | { readonly kind: "withdraw"; readonly id: string }
  /** Opens the nested run that carries out `attempt`. */
  | {
      readonly kind: "nest";
      readonly attempt: Attempt;
      readonly nestable: Nestable;
      readonly state: WorkflowRun;
      readonly budgetUsd?: number;
    }
  /** Ends a nested run and all below it, in the same transaction. */
  | { readonly kind: "end-run"; readonly runId: string; readonly why: string };

export type Plan = {
  /** Absent when the run itself does not change. */
  readonly run?: StoredRun;
  readonly changed: readonly Attempt[];
  readonly added: readonly Attempt[];
  readonly effects: readonly Effect[];
  /** The owner acted, which counts for every run of its task. */
  readonly acted?: true;
  /** The turns of the owner run low: its other runs stop with this one. */
  readonly turnsLow?: true;
};

/** How an execution that just started is taken on, by the kind of its node. */
export type BeginStep = (
  draft: EngineDraft,
  node: GraphNode,
  key: AttemptKey,
) => void;

export const keyOf = (a: AttemptKey): string =>
  JSON.stringify([a.node, a.execution, a.item ?? null, a.try]);

export class EngineDraft {
  private state: WorkflowRun;
  private closed: Partial<StoredRun> | undefined;
  private readonly attempts: Map<string, Attempt>;
  private readonly changed = new Set<string>();
  private readonly added = new Set<string>();
  private readonly effects: Effect[] = [];
  private acted = false;
  turnsLow = false;
  /** The budgets of the nested runs that this step hands out, by attempt. */
  readonly promised = new Map<string, number>();

  constructor(
    readonly view: EngineView,
    private readonly begin: BeginStep,
  ) {
    this.state = view.run.state;
    this.attempts = new Map(view.attempts.map((a) => [keyOf(a), a]));
  }

  get run(): WorkflowRun {
    return this.state;
  }

  move(state: WorkflowRun): void {
    this.state = state;
  }

  all(): readonly Attempt[] {
    return [...this.attempts.values()];
  }

  put(attempt: Attempt): void {
    const key = keyOf(attempt);
    if (!this.attempts.has(key)) this.added.add(key);
    else if (!this.added.has(key)) this.changed.add(key);
    this.attempts.set(key, attempt);
  }

  send(effect: Effect): void {
    this.effects.push(effect);
  }

  tell(body: string): void {
    this.send({ kind: "tell", body });
  }

  /** Whether this step sends the owner something to act on. */
  speaks(): boolean {
    return this.effects.some((e) => e.kind === "tell" || e.kind === "step");
  }

  /** Whether this step starts a nested run or asks a question. */
  starts(): boolean {
    return this.effects.some((e) => e.kind === "nest" || e.kind === "ask");
  }

  /** Takes back what was to be told: a report replaces it. */
  silence(): void {
    const kept = this.effects.filter((e) => e.kind !== "tell");
    this.effects.splice(0, this.effects.length, ...kept);
  }

  /** The owner acted, so what still waits is reminded of again. */
  beginAnew(): void {
    this.acted = true;
    for (const attempt of this.all()) {
      if (!attempt.ownerReminded) continue;
      const { ownerReminded: _, ...rest } = attempt;
      this.put(rest);
    }
  }

  node(id: string): GraphNode {
    const found = this.state.graph.nodes.find((n) => n.id === id);
    if (!found) throw new Error(`there is no node ${id}`);
    return found;
  }

  executionOf({ node, execution }: AttemptKey) {
    return this.state.executions.find(
      (e) => e.node === node && e.number === execution,
    );
  }

  /** How the domain has what the attempt is for: its item, or its execution. */
  standing(attempt: AttemptKey) {
    const execution = this.executionOf(attempt);
    return attempt.item === undefined
      ? execution
      : execution?.items?.[attempt.item];
  }

  /** What runs for the attempt now waits. */
  suspend({ node, item }: AttemptKey, heldFor: HoldReason): void {
    this.state =
      item === undefined
        ? holdNode(this.state, node, heldFor)
        : holdItem(this.state, node, item, heldFor);
  }

  /** It goes on; an item may first wait for a free place. */
  release({ node, item }: AttemptKey): void {
    this.state =
      item === undefined
        ? releaseNode(this.state, node)
        : releaseItem(this.state, node, item);
  }

  ref(item?: number): RunRef {
    const own = { workflow: this.view.workflow, run: this.view.run.id };
    const outer = this.view.nesting.above?.outer;
    if (!outer) return own;
    const { workflow, run, step } = outer;
    const inItem = outer.item ?? item;
    return {
      workflow,
      run,
      nested: {
        ...own,
        step,
        ...(inItem !== undefined && { item: inItem + 1 }),
      },
    };
  }

  /** Starts what is due and takes each new execution on. */
  startDue(): void {
    const { run, started, dropped } = startDue(this.state);
    this.state = run;
    if (dropped.length > 0) this.tell(droppedMessage(this.ref(), dropped));
    for (const { node, number } of started) {
      const key = {
        runId: this.view.run.id,
        node,
        execution: number,
        try: 1,
      };
      const missing = missingInputs(this.state, this.node(node), []);
      if (missing.length === 0) this.begin(this, this.node(node), key);
      else {
        const attempt = fresh(key);
        this.hold(attempt, { kind: "missing-input", inputs: missing });
      }
    }
  }

  /** The attempt and its node wait for the owner, who is told at once. */
  hold(attempt: Attempt, reason: HeldReason, task?: string): void {
    // A step whose task ended while it asked now waits for a decision instead.
    if (this.standing(attempt)?.heldFor === "answer") this.release(attempt);
    if (this.standing(attempt)?.state === "running") {
      this.suspend(attempt, "owner");
    }
    const node = this.node(attempt.node);
    const { item } = attempt;
    // A person's outputs are the answer, and a clear answer is the outcome.
    const person = node.kind === "human";
    const outputs =
      this.standing(attempt)?.outputs ?? (person ? attempt.outputs : undefined);
    // An item takes no edge: its owner says which outcome it had.
    const takeable =
      item !== undefined && node.kind !== "end" && node.kind !== "human"
        ? node.outcomes
        : this.state.graph.edges
            .filter((e) => e.from === node.id && e.to !== OWNER)
            .filter((e) => !person || (attempt.outcome ?? e.on) === e.on)
            // No person can have meant that a loop is spent.
            .filter(
              (e) => reason.kind !== "unclear-answer" || e.on !== "exhausted",
            )
            .map((e) => e.on);
    const of = this.executionOf(attempt)?.items?.length ?? 0;
    const { ownerReminded: _, approved: __, askedRule, ...rest } = attempt;
    this.put({
      ...rest,
      ...(reason.kind === "approval" && { askedRule: reason.rule }),
      state: "held",
      reason: why(reason),
      told: true,
    });
    this.tell(
      heldMessage({
        ...this.ref(item),
        step: node.id,
        ...(item !== undefined && { item: { number: item + 1, of } }),
        ...(task !== undefined && { task }),
        takeable: [...new Set(takeable)],
        needs: outputs
          ? []
          : item !== undefined &&
              (node.kind === "agent" || node.kind === "workflow")
            ? (node.outputs ?? [])
            : GraphNode.outputsOf(node),
        reason,
      }),
    );
  }

  get isClosed(): boolean {
    return this.closed !== undefined;
  }

  close(status: RunStatus, result?: RunResult): void {
    this.closed = {
      status,
      ...(result !== undefined && { result }),
      endedAt: new Date(this.view.now).toISOString(),
    };
  }

  plan(): Plan {
    const { run } = this.view;
    const moved = this.state !== run.state || this.closed !== undefined;
    const pick = (keys: ReadonlySet<string>) =>
      [...keys].flatMap((k) => this.attempts.get(k) ?? []);
    // The count of the tree is only what this step read.
    const { tree: _, ...state } = this.state;
    return {
      ...(moved && { run: { ...run, ...this.closed, state } }),
      changed: pick(this.changed),
      added: pick(this.added),
      effects: this.effects,
      ...(this.acted && { acted: true }),
      ...(this.turnsLow && { turnsLow: true }),
    };
  }
}

/** What the attempt keeps of why it is held. */
function why(reason: HeldReason): string {
  switch (reason.kind) {
    case "edge":
      return `the graph leaves \`${reason.on}\` to the owner`;
    case "no-outcome":
      return "no `finish_node`, also after a reminder";
    case "missing-input":
      return `no value for ${reason.inputs.join(", ")}`;
    case "canceled":
      return reason.nested
        ? "its nested run was canceled"
        : "its task was canceled";
    case "dismissed":
      return "its question was closed without an answer";
    case "approval":
    case "refused":
      return reason.why;
    default:
      return reason.kind;
  }
}

export function fresh(key: AttemptKey): Attempt {
  return {
    ...key,
    state: "waiting",
    costUsd: 0,
    told: false,
    reminded: false,
  };
}
