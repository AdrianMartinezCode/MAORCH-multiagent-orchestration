// A runner's deps with the use cases about tool calls, as main builds them.

import { RegistryToolOfferReader } from "../../src/adapters/out/registry/registry-tool-offer.reader.ts";
import { SqliteUnitOfWork } from "../../src/adapters/out/sqlite/sqlite-unit-of-work.ts";
import type { DecideToolUsePort } from "../../src/core/engine/decide-tool-use/decide-tool-use.port.ts";
import type { RunToolCallPort } from "../../src/core/engine/run-tool-call/run-tool-call.port.ts";
import {
  type RunToolCallDeps,
  RunToolCallUseCase,
} from "../../src/core/engine/run-tool-call/run-tool-call.use-case.ts";
import { FindMessageUseCase } from "../../src/core/message/queries/find-message/find-message.use-case.ts";
import { ChargeTaskUseCase } from "../../src/core/task/commands/charge-task/charge-task.use-case.ts";
import { RecordTaskEventUseCase } from "../../src/core/task/commands/record-task-event/record-task-event.use-case.ts";
import { ListLatestTaskEventsUseCase } from "../../src/core/task/queries/list-latest-task-events/list-latest-task-events.use-case.ts";
import type { ToolOfferReader } from "../../src/core/turn/ports/out/tool-offer.reader.ts";
import type { WorkflowRepository } from "../../src/core/workflow/ports/out/workflow.repository.ts";
import type { FeatureUseCases } from "../../src/features/types.ts";
import { featureUseCases } from "../../src/main/features.ts";
import type { Repositories } from "../../src/main/repositories.ts";
import { taskReadsModule } from "../../src/main/task-lifecycle.module.ts";
import {
  type DecideToolUseModuleDeps,
  decideToolUseModule,
} from "../../src/main/tool-call.module.ts";
import { cancellingPorts, noRunEngine, noTaskWork } from "./tasks.ts";

export const withToolUse = <D extends DecideToolUseModuleDeps>(
  deps: D,
): D & { decideToolUse: DecideToolUsePort } => ({
  ...deps,
  ...decideToolUseModule(deps),
});

export const withToolCalls = <
  D extends Omit<RunToolCallDeps, "features" | "auditLog" | "toolOffers"> & {
    store: Repositories;
    workflows: WorkflowRepository;
  },
>(
  deps: D,
  /** Replaces what a test fakes of the features' use cases. */
  fake: (features: FeatureUseCases) => FeatureUseCases = (f) => f,
): D & { runToolCall: RunToolCallPort; toolOffers: ToolOfferReader } => {
  const toolOffers = new RegistryToolOfferReader(deps.store);
  const built = featureUseCases({
    ...taskReadsModule(deps.store.tasks),
    recordTaskEvent: new RecordTaskEventUseCase(deps.store.tasks),
    listTasks: deps.tasks.listTasks,
    ...cancellingPorts(deps.store),
    ...noTaskWork,
    runEngine: noRunEngine,
    findMessage: new FindMessageUseCase(deps.store),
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
    toolOffers,
    runToolCall: new RunToolCallUseCase({
      features: fake(built),
      auditLog: deps.store,
      toolOffers,
      ...deps,
    }),
  };
};
