// What the worktree and branch sweep asks the application: the tasks, for their
// folders, and the questions of `core/worktree` about what holds an item, asked
// again right before each change.
import type { ListRecentTasksPort } from "../../../core/task/ports/in/list-recent-tasks.port.ts";
import type { CheckKeptAfterTimeoutPort } from "../../../core/worktree/ports/in/check-kept-after-timeout.port.ts";
import type { FindHuntOriginPort } from "../../../core/worktree/ports/in/find-hunt-origin.port.ts";
import type { FindWorktreeHoldPort } from "../../../core/worktree/ports/in/find-worktree-hold.port.ts";

export type SweepPorts = {
  listRecentTasks: ListRecentTasksPort;
  findWorktreeHold: FindWorktreeHoldPort;
  findHuntOrigin: FindHuntOriginPort;
  checkKeptAfterTimeout: CheckKeptAfterTimeoutPort;
};
