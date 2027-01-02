import type { WorktreeFolder } from "../../domain/model/worktree-instance.ts";

export interface WorktreeReader {
  /** The instance worktrees there are; none without a worktrees folder. */
  instances(): WorktreeFolder[];
  /**
   * A worktree's commit and whether it has uncommitted changes. One that cannot
   * be read, or not in time, is dirty; one whose folder is gone is not.
   */
  state(path: string): Promise<{ head: string | null; dirty: boolean }>;
  /** Commits of `head` or `branch` that `workspace`'s HEAD lacks; null if unread. */
  ahead(
    workspace: string,
    head: string,
    branch: string,
  ): Promise<number | null>;
}
