import type { Effort } from "../../../../core/agent/domain/model/agent-spec.ts";
import type { Task } from "../../../../core/task/domain/model/task.ts";
import type { TaskState } from "../../../../core/task/domain/model/task-state.ts";

/** Announces what a write queued or cancelled. Call it after the commit. */
export type Announce = () => void;

/** A task the owner would create for a node. */
export type NodeTaskAsk = {
  readonly owner: string;
  readonly ownerTask: string;
  /** An agent id, or `team:<id>`. */
  readonly to: string;
  readonly input: string;
  /** The owner's task, when it is not stored yet: a start outside a task. */
  readonly opens?: Task;
};

/**
 * What the gate says. `wait` passes by itself, `ask` wants an approval, and
 * `never` stays refused.
 */
export type NodeTaskCheck =
  | {
      readonly decision: "allow";
      /** The most the task may be given; absent when nothing limits it. */
      readonly budgetUsd?: number;
      /** What `create` needs; only the gateway reads it. */
      readonly draft: unknown;
    }
  | {
      readonly decision: "wait" | "ask" | "never";
      readonly reason: string;
      /** The gate's rule, for the owner. */
      readonly rule?: string;
      /** With `ask`: what `create` needs once the approval is there. */
      readonly draft?: unknown;
    };

/** What the engine adds to an allowed task. */
export type NewNodeTask = {
  readonly draft: unknown;
  /** Never more than the check answered is given. */
  readonly budgetUsd?: number;
  readonly effort?: Effort;
  readonly tainted: boolean;
};

export type NodeTaskState = {
  readonly state: TaskState;
  readonly result?: string;
  readonly error?: string;
  /** What it asks, while it waits for input. */
  readonly question?: string;
  readonly costUsd: number;
  readonly tainted: boolean;
  /** The agent that does it. */
  readonly agent: string;
  readonly thread: string;
  readonly budgetUsd?: number;
  /** Its budget is used up. */
  readonly spent?: boolean;
  /** Another feature holds the task open, such as an eval run. */
  readonly heldElsewhere?: boolean;
};

/**
 * The tasks of agent nodes. `create`, `cancel` and `taint` run inside the
 * caller's transaction.
 */
export interface NodeTaskGateway {
  check(ask: NodeTaskAsk): Promise<NodeTaskCheck>;
  /** The task gets no notice back to its creator. */
  create(task: NewNodeTask): {
    readonly taskId: string;
    readonly announce: Announce;
  };
  /** Nothing happens to a task that has ended. */
  cancel(taskId: string, by: string, reason: string): Announce;
  taint(taskId: string): Announce;
  state(taskId: string): NodeTaskState | null;
}
