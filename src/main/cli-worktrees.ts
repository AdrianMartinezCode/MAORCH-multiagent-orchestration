// `worktrees`: what it opens and builds. The sweep only reads the database, so it
// opens no store and migrates nothing.
import { dirname } from "node:path";
import {
  asksManySweepActions,
  type CliValues,
} from "../adapters/in/cli/arguments.ts";
import type { MainIO } from "../adapters/in/cli/command-context.ts";
import { usage } from "../adapters/in/cli/usage.ts";
import { worktreesReport } from "../adapters/in/cli/worktree/get-last-sweep.cli.ts";
import { worktreesPlan } from "../adapters/in/cli/worktree/plan-worktree-sweep.cli.ts";
import { worktreesRestore } from "../adapters/in/cli/worktree/restore-swept-branch.cli.ts";
import { worktreesPrune } from "../adapters/in/cli/worktree/sweep-worktrees.cli.ts";
import { defaultWorktreesDir } from "../adapters/out/git/worktrees-dir.ts";
import { openReadOnlyDatabase } from "../adapters/out/sqlite/sqlite-database.ts";
import { lockDatabase } from "../adapters/out/system/server-lock.ts";
import { systemClock } from "../adapters/out/system/system-clock.ts";
import { entitiesOf } from "./cli-entities.ts";
import { SqliteTaskPlaceReader } from "../features/workflows/adapters/out/sqlite/sqlite-task-place.reader.ts";
import { threadReadsModule } from "./message.module.ts";
import { taskReadsModule } from "./task-lifecycle.module.ts";
import {
  keptAfterTimeoutModule,
  sweepReportModule,
  worktreeSweepModule,
} from "./worktree.module.ts";

/**
 * `worktrees`: the dry run, `--prune` (one sweep), `--report` (the last one) or
 * `--restore` (a branch a sweep removed). The database is read only.
 */
export async function worktreesCommand(
  values: CliValues,
  io: MainIO,
): Promise<number> {
  const { restore } = values;
  if (asksManySweepActions(values)) {
    io.err(
      `error: worktrees takes only one of --prune, --report and --restore\n\n${usage()}`,
    );
    return 2;
  }
  const dataDir = dirname(values.db);
  let release = () => {};
  let store: ReturnType<typeof openReadOnlyDatabase> | undefined;
  try {
    if (values.report) {
      await worktreesReport(sweepReportModule(dataDir).getLastSweep, io.out);
      return 0;
    }
    // A sweep changes things: never beside a server, which may run its own.
    if (values.prune) release = lockDatabase(values.db).release;
    store = openReadOnlyDatabase(values.db);
    const threadReads = threadReadsModule(store);
    const entities = entitiesOf(values.agents, values.db, io, values.memory);
    const taskReads = taskReadsModule(store.tasks);
    const ctx = {
      ...worktreeSweepModule({
        ...taskReads,
        ...keptAfterTimeoutModule(taskReads),
        ...threadReads,
        taskPlaces: new SqliteTaskPlaceReader(store.db),
        listSpecs: entities.agents.listSpecs,
        worktreesDir:
          values.worktrees ?? defaultWorktreesDir(entities.agentsDir),
        dataDir,
        clock: systemClock,
      }),
      out: io.out,
    };
    if (restore !== undefined) {
      return (await worktreesRestore(ctx, restore)) ? 0 : 1;
    }
    if (values.prune) await worktreesPrune(ctx);
    else await worktreesPlan(ctx, { json: values.json });
    return 0;
  } catch (e) {
    io.err(`error: ${(e as Error).message}`);
    return 1;
  } finally {
    store?.close();
    release();
  }
}
