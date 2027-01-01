// The git branch a task's agent works on, so its failure can say where the work
// is (ADR 0213). git sits behind it.

import type { Task } from "../../domain/model/task.ts";
import type { TaskBranch } from "../../domain/model/task-notice.ts";

export interface TaskBranchReader {
  /**
   * The commits of the task's branch that its base does not have. Null when the
   * agent has no worktree, the branch adds no commit, or git cannot say; never
   * throws.
   */
  unmerged(task: Task): TaskBranch | null;
}
