// The worktree module as `main` builds it, over a test's database.

import type { SweepPorts } from "../../src/adapters/out/git/sweep-ports.ts";
import type { AgentSpec } from "../../src/core/agent/domain/model/agent-spec.ts";
import type { ThreadReader } from "../../src/core/message/ports/out/thread.reader.ts";
import { ListWorktreesQuery } from "../../src/core/worktree/queries/list-worktrees/list-worktrees.query.ts";
import { threadReadsModule } from "../../src/main/message.module.ts";
import { taskReadsModule } from "../../src/main/task-lifecycle.module.ts";
import {
  worktreeListModule,
  worktreeModule,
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

/** What the sweep asks, answered from `store`. */
export const sweepPorts = (
  store: Pick<Repositories, "tasks"> & Pick<ThreadReader, "threadMessages">,
): SweepPorts =>
  worktreeModule({
    ...taskReadsModule(store.tasks),
    ...threadReadsModule(store),
  });
