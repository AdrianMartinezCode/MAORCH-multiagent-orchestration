// The worktree module as `main` builds it, over a test's database.

import type { Gh } from "../../src/adapters/out/git/sweep-exec.ts";
import type { ProcessScan } from "../../src/adapters/out/git/sweep-in-use.ts";
import type { SweepPorts } from "../../src/adapters/out/git/sweep-ports.ts";
import type { AgentSpec } from "../../src/core/agent/domain/model/agent-spec.ts";
import type { ThreadReader } from "../../src/core/message/ports/out/thread.reader.ts";
import type { TaskPlaceReader } from "../../src/core/task/ports/out/task-place.reader.ts";
import { SweepWorktreesCommand } from "../../src/core/worktree/commands/sweep-worktrees/sweep-worktrees.command.ts";
import { ListWorktreesQuery } from "../../src/core/worktree/queries/list-worktrees/list-worktrees.query.ts";
import { threadReadsModule } from "../../src/main/message.module.ts";
import type { Repositories } from "../../src/main/repositories.ts";
import { taskReadsModule } from "../../src/main/task-lifecycle.module.ts";
import {
  keptAfterTimeoutModule,
  worktreeListModule,
  worktreeModule,
  worktreeSweepModule,
} from "../../src/main/worktree.module.ts";

/** The task reads the worktree module takes, as `main` builds them. */
const taskReads = (tasks: Repositories["tasks"]) => {
  const reads = taskReadsModule(tasks);
  return { ...reads, ...keptAfterTimeoutModule(reads) };
};

/** The instances `list-worktrees` gives over `store`. */
export const listInstances = async ({
  store,
  specs,
  worktreesDir,
}: {
  store: Pick<Repositories, "tasks"> & Pick<ThreadReader, "threadMessages">;
  specs: readonly AgentSpec[];
  worktreesDir: string;
}) =>
  (
    await worktreeListModule({
      ...taskReads(store.tasks),
      ...threadReadsModule(store),
      listSpecs: { execute: () => [...specs] },
      worktreesDir,
    }).listWorktrees.execute(new ListWorktreesQuery())
  ).instances;

/** One sweep over `store`, as `main` builds it. */
export const runSweep = ({
  store,
  specs,
  now = Date.now,
  signal,
  ...options
}: {
  store: Pick<Repositories, "tasks"> &
    Pick<ThreadReader, "threadMessages"> & { taskPlaces?: TaskPlaceReader };
  specs: () => readonly AgentSpec[];
  worktreesDir: string;
  dataDir: string;
  gh: Gh;
  now?: () => number;
  signal?: AbortSignal;
  readProcesses?: () => Promise<ProcessScan>;
}) =>
  worktreeSweepModule({
    ...taskReads(store.tasks),
    ...threadReadsModule(store),
    taskPlaces: store.taskPlaces,
    listSpecs: { execute: () => [...specs()] },
    clock: { now },
    ...options,
  }).sweepWorktrees.execute(new SweepWorktreesCommand(signal));

/** What the sweep asks, answered from `store`. */
export const sweepPorts = (
  store: Pick<Repositories, "tasks"> &
    Pick<ThreadReader, "threadMessages"> & { taskPlaces?: TaskPlaceReader },
): SweepPorts =>
  worktreeModule({
    ...taskReads(store.tasks),
    ...threadReadsModule(store),
    taskPlaces: store.taskPlaces,
  });
