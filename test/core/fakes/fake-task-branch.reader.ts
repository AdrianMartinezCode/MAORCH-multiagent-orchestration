import type { TaskBranch } from "../../../src/core/task/domain/model/task-notice.ts";
import type { TaskBranchReader } from "../../../src/core/task/ports/out/task-branch.reader.ts";

export class FakeTaskBranchReader implements TaskBranchReader {
  /** What every task's branch reads as; null: nothing to name. */
  branch: TaskBranch | null = null;

  unmerged(): TaskBranch | null {
    return this.branch;
  }
}
