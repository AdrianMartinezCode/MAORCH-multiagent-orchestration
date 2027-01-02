// The reports module over a real database, for the tests that fail a later write
// and look at what the earlier ones left.

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EventBus } from "../../../src/adapters/out/memory/event-bus.ts";
import { openDatabase } from "../../../src/adapters/out/sqlite/schema.ts";
import { SqliteDatabase } from "../../../src/adapters/out/sqlite/sqlite-database.ts";
import { SqliteUnitOfWork } from "../../../src/adapters/out/sqlite/sqlite-unit-of-work.ts";
import { FindTaskChainUseCase } from "../../../src/core/task/queries/find-task-chain/find-task-chain.use-case.ts";
import {
  type EvalReportsModuleDeps,
  evalReportsModule,
} from "../../../src/features/evals/eval-reports.module.ts";
import { systemClock } from "../../clock.ts";
import { hostPorts } from "../../ports.ts";
import { taskPorts } from "../../support/tasks.ts";

export function atomicSetup() {
  const dir = mkdtempSync(join(tmpdir(), "evals-atomic-"));
  const path = join(dir, "agents.db");
  const store = new SqliteDatabase(path);
  // A second connection: it sees only what was committed.
  const reader = openDatabase(path);
  const events = new EventBus();
  const published: unknown[] = [];
  events.subscribe((e) => published.push(e));
  const { applyTaskChanges } = taskPorts(store, events);

  /** The module; `eval-lead` and `builder` are agents unless a test says else. */
  const build = (over: Partial<EvalReportsModuleDeps> = {}) =>
    evalReportsModule({
      evalReports: store.evalReports,
      evalTasks: store.evalTasks,
      evalFindings: store.evalFindings,
      evalRuns: store.evalRuns,
      evalProposals: store.evalProposals,
      findAgent: {
        execute: ({ id }) =>
          ({ id }) as unknown as ReturnType<
            EvalReportsModuleDeps["findAgent"]["execute"]
          >,
      },
      loadTeams: { execute: () => ({ teams: [], errors: [] }) } as never,
      listRejectedApprovals: { execute: () => [] },
      applyTaskChanges,
      findTaskChain: new FindTaskChainUseCase(store.tasks),
      unitOfWork: new SqliteUnitOfWork(store),
      projectRoot: { definitionsDir: dir },
      ids: hostPorts.ids,
      clock: systemClock,
      events,
      ...over,
    });

  type Table = "eval_reports" | "eval_proposals" | "tasks" | "messages";
  const rows = (table: Table) => {
    const count = reader.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get();
    return (count as { n: number }).n;
  };

  const close = () => {
    reader.close();
    store.close();
    rmSync(dir, { recursive: true, force: true });
  };

  return { store, applyTaskChanges, published, build, rows, close };
}
