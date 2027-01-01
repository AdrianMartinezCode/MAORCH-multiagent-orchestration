// A runner's deps with the use cases about tool calls, as main builds them.

import { SqliteUnitOfWork } from "../../src/adapters/out/sqlite/sqlite-unit-of-work.ts";
import type { DecideToolUsePort } from "../../src/core/engine/decide-tool-use/decide-tool-use.port.ts";
import type { RunToolCallPort } from "../../src/core/engine/run-tool-call/run-tool-call.port.ts";
import {
  type RunToolCallDeps,
  RunToolCallUseCase,
} from "../../src/core/engine/run-tool-call/run-tool-call.use-case.ts";
import { ChargeTaskUseCase } from "../../src/core/task/commands/charge-task/charge-task.use-case.ts";
import { RecordTaskEventUseCase } from "../../src/core/task/commands/record-task-event/record-task-event.use-case.ts";
import { FindTaskChainUseCase } from "../../src/core/task/queries/find-task-chain/find-task-chain.use-case.ts";
import { FindThreadTaskUseCase } from "../../src/core/task/queries/find-thread-task/find-thread-task.use-case.ts";
import { GetTaskUseCase } from "../../src/core/task/queries/get-task/get-task.use-case.ts";
import { ListLatestTaskEventsUseCase } from "../../src/core/task/queries/list-latest-task-events/list-latest-task-events.use-case.ts";
import { ListRecentTasksUseCase } from "../../src/core/task/queries/list-recent-tasks/list-recent-tasks.use-case.ts";
import { ListSubtasksUseCase } from "../../src/core/task/queries/list-subtasks/list-subtasks.use-case.ts";
import { ListTaskEventsOfTypeUseCase } from "../../src/core/task/queries/list-task-events-of-type/list-task-events-of-type.use-case.ts";
import type { FeatureUseCases } from "../../src/features/types.ts";
import {
  type DecideToolUseModuleDeps,
  decideToolUseModule,
} from "../../src/main/engine.module.ts";
import { featureUseCases } from "../../src/main/features.ts";
import type { Store } from "../../src/ports/store/store.ts";
import { cancellingPorts, noTaskWork } from "./tasks.ts";

export const withToolUse = <D extends DecideToolUseModuleDeps>(
  deps: D,
): D & { decideToolUse: DecideToolUsePort } => ({
  ...deps,
  ...decideToolUseModule(deps),
});

export const withToolCalls = <
  D extends Omit<RunToolCallDeps, "features"> & { store: Store },
>(
  deps: D,
  /** Replaces what a test fakes of the features' use cases. */
  fake: (features: FeatureUseCases) => FeatureUseCases = (f) => f,
): D & { runToolCall: RunToolCallPort } => {
  const built = featureUseCases({
    findTaskChain: new FindTaskChainUseCase(deps.store.tasks),
    findThreadTask: new FindThreadTaskUseCase(deps.store.tasks),
    listRecentTasks: new ListRecentTasksUseCase(deps.store.tasks),
    listSubtasks: new ListSubtasksUseCase(deps.store.tasks),
    listTaskEventsOfType: new ListTaskEventsOfTypeUseCase(deps.store.tasks),
    recordTaskEvent: new RecordTaskEventUseCase(deps.store.tasks),
    listTasks: deps.tasks.listTasks,
    ...cancellingPorts(deps.store),
    getTask: new GetTaskUseCase(deps.store.tasks),
    ...noTaskWork,
    // The tools of a turn start no task through a feature.
    createTask: {
      execute: () => Promise.reject(new Error("withToolCalls starts no task")),
    },
    chargeTask: new ChargeTaskUseCase(
      deps.store.tasks,
      new SqliteUnitOfWork(deps.store),
    ),
    listLatestTaskEvents: new ListLatestTaskEventsUseCase(deps.store.tasks),
    listPendingApprovals: deps.approvals.listPending,
    grantApproval: deps.approvals.grant,
    listRejectedApprovals: deps.approvals.listRejected,
    ...deps,
  });
  return {
    ...deps,
    runToolCall: new RunToolCallUseCase({ features: fake(built), ...deps }),
  };
};
