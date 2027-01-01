// The worktree module as `main` builds it, over a test's database.

import type { Gh } from "../../src/adapters/out/git/sweep-exec.ts";
import type { SweepPorts } from "../../src/adapters/out/git/sweep-ports.ts";
import type { AgentSpec } from "../../src/core/agent/domain/model/agent-spec.ts";
import type { ThreadReader } from "../../src/core/message/ports/out/thread.reader.ts";
import { SweepWorktreesCommand } from "../../src/core/worktree/commands/sweep-worktrees/sweep-worktrees.command.ts";
import { ListWorktreesQuery } from "../../src/core/worktree/queries/list-worktrees/list-worktrees.query.ts";
import { threadReadsModule } from "../../src/main/message.module.ts";
import { taskReadsModule } from "../../src/main/task-lifecycle.module.ts";
import {
  worktreeListModule,
  worktreeModule,
  worktreeSweepModule,
} from "../../src/main/worktree.module.ts";
import type { Repositories } from "../../src/ports/store/store.ts";

/** The instances `list-worktrees` gives over `store`. */
export const listInstances = ({
  store,
  specs,
  worktreesDir,
}: {
  store: Pick<Repositories, "tasks"> & Pick<ThreadReader, "threadMessages">;
  specs: readonly AgentSpec[];
  worktreesDir: string;
}) =>
  worktreeListModule({
    ...taskReadsModule(store.tasks),
    ...threadReadsModule(store),
    listSpecs: { execute: () => [...specs] },
    worktreesDir,
  }).listWorktrees.execute(new ListWorktreesQuery());

/** One sweep over `store`, as `main` builds it. */
export const runSweep = ({
  store,
  specs,
  now = Date.now,
  signal,
  ...options
}: {
  store: Pick<Repositories, "tasks"> & Pick<ThreadReader, "threadMessages">;
  specs: () => readonly AgentSpec[];
  worktreesDir: string;
  dataDir: string;
  gh: Gh;
  now?: () => number;
  signal?: AbortSignal;
}) =>
  worktreeSweepModule({
    ...taskReadsModule(store.tasks),
    ...threadReadsModule(store),
    listSpecs: { execute: () => [...specs()] },
    clock: { now },
    ...options,
  }).sweepWorktrees.execute(new SweepWorktreesCommand(signal));

/** What the sweep asks, answered from `store`. */
export const sweepPorts = (
  store: Pick<Repositories, "tasks"> & Pick<ThreadReader, "threadMessages">,
): SweepPorts =>
  worktreeModule({
    ...taskReadsModule(store.tasks),
    ...threadReadsModule(store),
  });
