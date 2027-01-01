// The worktree's use cases (ADR 0206), built by hand over the in ports of the
// task and message entities.

import { GitWorktreeReader } from "../adapters/out/git/git-worktree.reader.ts";
import type { ListAgentSpecsPort } from "../core/agent/ports/in/list-agent-specs.port.ts";
import type { ListThreadMessagesPort } from "../core/message/ports/in/list-thread-messages.port.ts";
import type { FindTaskChainPort } from "../core/task/ports/in/find-task-chain.port.ts";
import type { FindThreadTaskPort } from "../core/task/ports/in/find-thread-task.port.ts";
import type { ListRecentTasksPort } from "../core/task/ports/in/list-recent-tasks.port.ts";
import type { ListSubtasksPort } from "../core/task/ports/in/list-subtasks.port.ts";
import type { ListTaskEventsOfTypePort } from "../core/task/ports/in/list-task-events-of-type.port.ts";
import type { CheckKeptAfterTimeoutPort } from "../core/worktree/ports/in/check-kept-after-timeout.port.ts";
import type { FindHuntOriginPort } from "../core/worktree/ports/in/find-hunt-origin.port.ts";
import type { FindWorktreeHoldPort } from "../core/worktree/ports/in/find-worktree-hold.port.ts";
import type { ListWorktreesPort } from "../core/worktree/ports/in/list-worktrees.port.ts";
import { CheckKeptAfterTimeoutUseCase } from "../core/worktree/queries/check-kept-after-timeout/check-kept-after-timeout.use-case.ts";
import { FindHuntOriginUseCase } from "../core/worktree/queries/find-hunt-origin/find-hunt-origin.use-case.ts";
import { FindWorktreeHoldUseCase } from "../core/worktree/queries/find-worktree-hold/find-worktree-hold.use-case.ts";
import { ListWorktreesUseCase } from "../core/worktree/queries/list-worktrees/list-worktrees.use-case.ts";

export type WorktreeModule = {
  listRecentTasks: ListRecentTasksPort;
  findWorktreeHold: FindWorktreeHoldPort;
  findHuntOrigin: FindHuntOriginPort;
  checkKeptAfterTimeout: CheckKeptAfterTimeoutPort;
};

/** The list of instances, over the worktrees of `worktreesDir`. */
export function worktreeListModule({
  worktreesDir,
  listSpecs,
  findThreadTask,
  listThreadMessages,
  listTaskEventsOfType,
}: {
  worktreesDir: string;
  listSpecs: ListAgentSpecsPort;
  findThreadTask: FindThreadTaskPort;
  listThreadMessages: ListThreadMessagesPort;
  listTaskEventsOfType: ListTaskEventsOfTypePort;
}): { listWorktrees: ListWorktreesPort } {
  return {
    listWorktrees: new ListWorktreesUseCase(
      new GitWorktreeReader(worktreesDir),
      listSpecs,
      findThreadTask,
      listThreadMessages,
      new CheckKeptAfterTimeoutUseCase(findThreadTask, listTaskEventsOfType),
    ),
  };
}

export function worktreeModule({
  findThreadTask,
  findTaskChain,
  listSubtasks,
  listRecentTasks,
  listTaskEventsOfType,
  listThreadMessages,
}: {
  findThreadTask: FindThreadTaskPort;
  findTaskChain: FindTaskChainPort;
  listSubtasks: ListSubtasksPort;
  listRecentTasks: ListRecentTasksPort;
  listTaskEventsOfType: ListTaskEventsOfTypePort;
  listThreadMessages: ListThreadMessagesPort;
}): WorktreeModule {
  return {
    listRecentTasks,
    findWorktreeHold: new FindWorktreeHoldUseCase(
      listRecentTasks,
      findThreadTask,
      findTaskChain,
      listSubtasks,
      listThreadMessages,
    ),
    findHuntOrigin: new FindHuntOriginUseCase(
      findThreadTask,
      findTaskChain,
      listSubtasks,
      listThreadMessages,
    ),
    checkKeptAfterTimeout: new CheckKeptAfterTimeoutUseCase(
      findThreadTask,
      listTaskEventsOfType,
    ),
  };
}
