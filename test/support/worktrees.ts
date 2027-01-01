// The worktree module as `main` builds it, over a test's database.

import type { SweepStore } from "../../src/adapters/out/git/sweep-plan.ts";
import type { ThreadReader } from "../../src/core/message/ports/out/thread.reader.ts";
import { threadReadsModule } from "../../src/main/message.module.ts";
import { taskReadsModule } from "../../src/main/task-lifecycle.module.ts";
import { worktreeModule } from "../../src/main/worktree.module.ts";
import type { Repositories } from "../../src/ports/store/store.ts";

/** What the sweep reads from `store`. */
export const sweepStore = (
  store: Pick<Repositories, "tasks"> & Pick<ThreadReader, "threadMessages">,
): SweepStore => ({
  tasks: store.tasks,
  ...worktreeModule({
    ...taskReadsModule(store.tasks),
    ...threadReadsModule(store),
  }),
});
