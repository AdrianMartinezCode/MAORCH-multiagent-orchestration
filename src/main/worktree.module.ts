// The worktree's use cases (ADR 0206), built by hand over the in ports of the
// task and message entities.

import { join } from "node:path";
import { FsSweepReportRepository } from "../adapters/out/fs/fs-sweep-report.repository.ts";
import { GitWorktreeReader } from "../adapters/out/git/git-worktree.reader.ts";
import {
  type GitWorktreeSweepDeps,
  GitWorktreeSweepGateway,
} from "../adapters/out/git/git-worktree-sweep.gateway.ts";
import { type Gh, ghCli } from "../adapters/out/git/sweep-exec.ts";
import type { ListAgentSpecsPort } from "../core/agent/ports/in/list-agent-specs.port.ts";
import { ListAgentSpecsQuery } from "../core/agent/queries/list-agent-specs/list-agent-specs.query.ts";
import type { ListThreadMessagesPort } from "../core/message/ports/in/list-thread-messages.port.ts";
import type { Clock } from "../core/shared/clock.ts";
import type { FindTaskChainPort } from "../core/task/ports/in/find-task-chain.port.ts";
import type { FindThreadTaskPort } from "../core/task/ports/in/find-thread-task.port.ts";
import type { ListRecentTasksPort } from "../core/task/ports/in/list-recent-tasks.port.ts";
import type { ListSubtasksPort } from "../core/task/ports/in/list-subtasks.port.ts";
import type { ListTaskEventsOfTypePort } from "../core/task/ports/in/list-task-events-of-type.port.ts";
import { RestoreSweptBranchUseCase } from "../core/worktree/commands/restore-swept-branch/restore-swept-branch.use-case.ts";
import { SweepWorktreesUseCase } from "../core/worktree/commands/sweep-worktrees/sweep-worktrees.use-case.ts";
import type { CheckKeptAfterTimeoutPort } from "../core/worktree/ports/in/check-kept-after-timeout.port.ts";
import type { FindHuntOriginPort } from "../core/worktree/ports/in/find-hunt-origin.port.ts";
import type { FindWorktreeHoldPort } from "../core/worktree/ports/in/find-worktree-hold.port.ts";
import type { GetLastSweepPort } from "../core/worktree/ports/in/get-last-sweep.port.ts";
import type { ListWorktreesPort } from "../core/worktree/ports/in/list-worktrees.port.ts";
import type { PlanWorktreeSweepPort } from "../core/worktree/ports/in/plan-worktree-sweep.port.ts";
import type { RestoreSweptBranchPort } from "../core/worktree/ports/in/restore-swept-branch.port.ts";
import type { SweepWorktreesPort } from "../core/worktree/ports/in/sweep-worktrees.port.ts";
import { CheckKeptAfterTimeoutUseCase } from "../core/worktree/queries/check-kept-after-timeout/check-kept-after-timeout.use-case.ts";
import type { TaskPlaceReader } from "../core/task/ports/out/task-place.reader.ts";
import { FindHuntOriginUseCase } from "../core/worktree/queries/find-hunt-origin/find-hunt-origin.use-case.ts";
import { FindTaskTreeUseCase } from "../core/worktree/queries/find-task-tree/find-task-tree.use-case.ts";
import { FindWorktreeHoldUseCase } from "../core/worktree/queries/find-worktree-hold/find-worktree-hold.use-case.ts";
import { GetLastSweepUseCase } from "../core/worktree/queries/get-last-sweep/get-last-sweep.use-case.ts";
import { ListWorktreesUseCase } from "../core/worktree/queries/list-worktrees/list-worktrees.use-case.ts";
import { PlanWorktreeSweepUseCase } from "../core/worktree/queries/plan-worktree-sweep/plan-worktree-sweep.use-case.ts";

export type WorktreeModule = {
  listRecentTasks: ListRecentTasksPort;
  findWorktreeHold: FindWorktreeHoldPort;
  findHuntOrigin: FindHuntOriginPort;
  checkKeptAfterTimeout: CheckKeptAfterTimeoutPort;
};

/** What the last sweep did, from the report in `dataDir`; it needs no database. */
export function sweepReportModule(dataDir: string): {
  getLastSweep: GetLastSweepPort;
} {
  return {
    getLastSweep: new GetLastSweepUseCase(new FsSweepReportRepository(dataDir)),
  };
}

/** The sweep of the worktrees of `worktreesDir`, reporting in `dataDir`. */
export function worktreeSweepModule({
  listSpecs,
  worktreesDir,
  dataDir,
  gh = ghCli(),
  readProcesses,
  clock,
  ...reads
}: Parameters<typeof worktreeModule>[0] & {
  listSpecs: ListAgentSpecsPort;
  worktreesDir: string;
  /** Where the report and the kept `runs/` folders go: the database's folder. */
  dataDir: string;
  /** Defaults to the real `gh`. */
  gh?: Gh;
  /** The processes that may use a folder; the machine's when not given. */
  readProcesses?: GitWorktreeSweepDeps["readProcesses"];
  /** The clock of the grace periods. */
  clock: Pick<Clock, "now">;
}): {
  planWorktreeSweep: PlanWorktreeSweepPort;
  sweepWorktrees: SweepWorktreesPort;
  restoreSweptBranch: RestoreSweptBranchPort;
} {
  const sweep = new GitWorktreeSweepGateway({
    ...worktreeModule(reads),
    specs: () => listSpecs.execute(new ListAgentSpecsQuery()),
    worktreesDir,
    filesDir: join(dataDir, "worktree-files"),
    gh,
    ...(readProcesses && { readProcesses }),
  });
  const reports = new FsSweepReportRepository(dataDir);
  return {
    planWorktreeSweep: new PlanWorktreeSweepUseCase(sweep, reports, clock),
    sweepWorktrees: new SweepWorktreesUseCase(sweep, reports, clock),
    restoreSweptBranch: new RestoreSweptBranchUseCase(sweep, reports),
  };
}

/** Whether a run was kept after a timeout: the list and the sweep both ask it. */
export function keptAfterTimeoutModule({
  findThreadTask,
  listTaskEventsOfType,
}: {
  findThreadTask: FindThreadTaskPort;
  listTaskEventsOfType: ListTaskEventsOfTypePort;
}): { checkKeptAfterTimeout: CheckKeptAfterTimeoutPort } {
  return {
    checkKeptAfterTimeout: new CheckKeptAfterTimeoutUseCase(
      findThreadTask,
      listTaskEventsOfType,
    ),
  };
}

/** The list of instances, over the worktrees of `worktreesDir`. */
export function worktreeListModule({
  worktreesDir,
  listSpecs,
  findThreadTask,
  listThreadMessages,
  checkKeptAfterTimeout,
}: {
  worktreesDir: string;
  listSpecs: ListAgentSpecsPort;
  findThreadTask: FindThreadTaskPort;
  listThreadMessages: ListThreadMessagesPort;
  /** From `keptAfterTimeoutModule`. */
  checkKeptAfterTimeout: CheckKeptAfterTimeoutPort;
}): { listWorktrees: ListWorktreesPort } {
  return {
    listWorktrees: new ListWorktreesUseCase(
      new GitWorktreeReader(worktreesDir),
      listSpecs,
      findThreadTask,
      listThreadMessages,
      checkKeptAfterTimeout,
    ),
  };
}

export function worktreeModule({
  findThreadTask,
  findTaskChain,
  listSubtasks,
  listRecentTasks,
  checkKeptAfterTimeout,
  listThreadMessages,
  taskPlaces,
}: {
  findThreadTask: FindThreadTaskPort;
  findTaskChain: FindTaskChainPort;
  listSubtasks: ListSubtasksPort;
  listRecentTasks: ListRecentTasksPort;
  /** From `keptAfterTimeoutModule`. */
  checkKeptAfterTimeout: CheckKeptAfterTimeoutPort;
  listThreadMessages: ListThreadMessagesPort;
  /** The run tables; undefined without the workflows feature. */
  taskPlaces: TaskPlaceReader | undefined;
}): WorktreeModule {
  const findTaskTree = new FindTaskTreeUseCase(findTaskChain, listSubtasks);
  return {
    listRecentTasks,
    findWorktreeHold: new FindWorktreeHoldUseCase(
      listRecentTasks,
      findThreadTask,
      findTaskTree,
      listThreadMessages,
    ),
    findHuntOrigin: new FindHuntOriginUseCase(
      findThreadTask,
      findTaskTree,
      listThreadMessages,
      taskPlaces ?? { placesOf: () => new Map() },
    ),
    checkKeptAfterTimeout,
  };
}
