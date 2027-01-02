// What a scorecard reads (ADR 0162 §2): plain rows, one per scored task, taken
// from the tables the core already has. Turning them into weeks and rates is
// domain/model/scorecard.ts; the SQL is adapters/out/sqlite/sqlite-scorecard.reader.ts.
import type { AgentId } from "../../../../core/agent/domain/model/agent-id.ts";
import type { TaskState } from "../../../../core/task/domain/model/task-state.ts";

/** A requester's rating of a finished task (`feedback`). */
export type FactRating = "good" | "mixed" | "bad";

/** What a scorecard covers: one agent's tasks, or a team's task trees. */
export type ScorecardScope =
  | { kind: "agent"; id: AgentId }
  | { kind: "team"; id: string };

/**
 * One scored task: the agent's own task, or for a team the root of a tree.
 * Counts marked "unit" cover the task itself for an agent and the whole tree
 * for a team; "tree" counts always cover the task and its descendants.
 */
export type ScorecardFact = {
  readonly id: string;
  readonly agent: AgentId;
  /** The task's state (`submitted` ... `canceled`). */
  readonly state: TaskState;
  readonly createdAt: string;
  readonly updatedAt: string;
  /**
   * The task's own cost, which already holds its descendants' (ADR 0067). A
   * team's is the root's; trees are never summed.
   */
  readonly costUsd: number;
  /** The requester's rating, else the latest one; null when unrated. */
  readonly rating: FactRating | null;
  /**
   * The rating read from the human's reaction (ADR 0172), only when the task has
   * no explicit rating; null otherwise. Never part of `rating`.
   */
  readonly autoRating: FactRating | null;
  /**
   * The verifier or reviewer task that judged this task's own work on the first
   * try: its state and result. Null when this is a rework, a checker, has no
   * parent, no checker was about it, or that checker has not completed.
   */
  readonly check: {
    state: string;
    result: string | null;
    /** Set when the checker is a step of a workflow run. */
    step?: { outcome: string | null };
  } | null;
  /** Unit: audit denials, `run.timeout` and `run.stalled` events, retried messages. */
  readonly denials: number;
  readonly timeouts: number;
  readonly stalls: number;
  readonly retries: number;
  /** Unit: committed turns of each task's own agent, and their tool calls. */
  readonly turns: number;
  readonly toolCalls: number;
  /** Tree: tasks including this one; their depths added up and the deepest. */
  readonly treeSize: number;
  readonly depthSum: number;
  readonly maxDepth: number;
  /** Tree: tasks beyond the first of each agent. */
  readonly rework: number;
  /** Tree: questions and approvals asked in the tree's threads. */
  readonly questions: number;
  readonly approvals: number;
};

/**
 * A real task's newest pass or fail judge row of one dimension (a row of no
 * run), for the scorecard's judge tiles.
 */
export type SampledGrade = {
  readonly taskId: string;
  /** When the task was created, which buckets it into a week. */
  readonly taskCreatedAt: string;
  readonly dimension: string;
  /** `judge:<rubric>@<sha>`. */
  readonly grader: string;
  readonly judgeModel: string;
  readonly verdict: "pass" | "fail" | "unknown";
};

/** What happened in one trial's task (and its subtasks for a team). */
export type TaskCounts = {
  readonly denials: number;
  readonly timeouts: number;
  readonly stalls: number;
  readonly retries: number;
  readonly turns: number;
  readonly questions: number;
};
