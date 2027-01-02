// The instance worktrees agentbus lists (ADR 0051).

import type { AgentId } from "../../../agent/domain/model/agent-id.ts";

/** One instance worktree, as its folder's name says. */
export type WorktreeFolder = {
  agent: AgentId;
  thread: string;
  /** Absolute. */
  path: string;
  branch: string;
  /** Relative to the worktrees folder. */
  folder: string;
};

/** A worktree with what it holds and whether its thread has work. */
export type WorktreeInstance = WorktreeFolder & {
  /** Commits on the worktree's HEAD or branch that the repo's HEAD lacks. */
  ahead: number | null;
  dirty: boolean;
  pending: number;
  running: boolean;
  /** The repo it belongs to; null for an agent that does not load. */
  workspace: string | null;
  /**
   * The thread's task failed after a turn timeout or a stall: the worktree may
   * hold the only copy of what the agent got done, so it is not pruned
   * (ADR 0116, 0117).
   */
  kept: boolean;
};

/** The instances listed, and how many there are in all. */
export type ListedInstances = {
  instances: WorktreeInstance[];
  total: number;
};
