// What a command of the CLI that writes the database is given: the opened
// database and the modules over it.

import type { CliValues, traceLimits } from "../adapters/in/cli/arguments.ts";
import type { MainIO } from "../adapters/in/cli/command-context.ts";
import { EventBus } from "../adapters/out/memory/event-bus.ts";
import { SqliteDatabase } from "../adapters/out/sqlite/sqlite-database.ts";
import { systemIds } from "../adapters/out/system/ids.ts";
import { systemClock } from "../adapters/out/system/system-clock.ts";
import { approvalModule } from "./approval.module.ts";
import { entitiesOf } from "./cli-entities.ts";
import { type StartedTasks, taskDeps } from "./cli-task-deps.ts";
import { cancellingModule } from "./engine.module.ts";
import { externalCallerModule } from "./external-caller.module.ts";
import { featureUseCases } from "./features.ts";
import { messageModule } from "./message.module.ts";
import { registryFileFor } from "./plugin-root.module.ts";
import { questionModule } from "./question.module.ts";
import { readsModule } from "./reads.module.ts";
import type { ServerContext } from "./run.ts";

import { taskLifecycleModule } from "./task-lifecycle.module.ts";
import { workflowModule } from "./workflow.module.ts";

export function openCliContext(
  command: string,
  values: CliValues,
  limits: ReturnType<typeof traceLimits>,
  io: MainIO,
) {
  const store = new SqliteDatabase(values.db, limits);
  // No listeners here: a command's events reach nobody.
  const events = new EventBus();
  const reads = readsModule(store);
  const message = messageModule({
    store,
    reads,
    events,
    clock: systemClock,
    ids: systemIds,
  });
  const externalCallers = externalCallerModule({
    store,
    clock: systemClock,
    ids: systemIds,
  });
  const question = questionModule({
    store,
    reads,
    events,
    clock: systemClock,
    message,
    externalCallers,
  });
  const lifecycle = taskLifecycleModule({
    store,
    reads,
    events,
    clock: systemClock,
    message,
  });
  const tasks = {
    ...lifecycle,
    ...question,
    ...cancellingModule({ ...lifecycle, store, events }),
  };
  const approvals = approvalModule({
    store,
    reads,
    events,
    clock: systemClock,
    ids: systemIds,
    message,
    externalCallers,
  });
  const entities = entitiesOf(values.agents, values.db, io, values.memory);
  const workflowViews = workflowModule({
    store,
    workflows: entities.workflows,
    agentsDir: entities.agentsDir,
    listSubtasks: tasks.listSubtasks,
  });
  // What starts a task (the gate, the real createTask) is built on first use.
  let started: Promise<StartedTasks> | undefined;
  const startTasks = (): Promise<StartedTasks> => {
    started ??= taskDeps({
      store,
      tasks,
      approvals,
      externalCallers,
      entities,
      features: ctx.features,
      workflowViews,
    });
    return started;
  };
  const ctx: ServerContext = {
    store,
    tasks,
    approvals,
    db: values.db,
    ...entities,
    features: featureUseCases({
      store,
      ...entities,
      clock: systemClock,
      ids: systemIds,
      findTaskChain: tasks.findTaskChain,
      listSubtasks: tasks.listSubtasks,
      listTaskEventsOfType: tasks.listTaskEventsOfType,
      findThreadTask: tasks.findThreadTask,
      listRecentTasks: tasks.listRecentTasks,
      recordTaskEvent: tasks.recordTaskEvent,
      listTasks: tasks.listTasks,
      applyTaskChanges: tasks.applyTaskChanges,
      announceEndedThreads: tasks.announceEndedThreads,
      runEngine: {
        // No command starts a run, and the gate is built only on first use.
        checkTaskCreation: {
          execute: () => Promise.reject(new Error("the CLI starts no run")),
        },
        resolveTaskWorkspace: {
          execute: () => {
            throw new Error("the CLI starts no run");
          },
        },
        checkAgentFolder: { execute: () => false },
        checkThreadQuiet: tasks.checkThreadQuiet,
        checkThreadEnded: tasks.checkThreadEnded,
        checkApprovalGrant: approvals.checkGrant,
        getThreadContext: tasks.getThreadContext,
        threads: store,
        turns: store.turnReader,
        askQuestions: tasks.askQuestions,
        findQuestion: tasks.findQuestion,
        withdrawQuestion: tasks.withdrawQuestion,
        findQuietQuestion: tasks.findQuietQuestion,
        withdrawTaskQuestion: tasks.withdrawTaskQuestion,
      },
      getTask: tasks.getTask,
      createTask: {
        execute: async (command) =>
          (await startTasks()).tasks.createTask.execute(command),
      },
      chargeTask: tasks.chargeTask,
      listLatestTaskEvents: tasks.listLatestTaskEvents,
      listPendingApprovals: approvals.listPending,
      grantApproval: approvals.grant,
      listRejectedApprovals: approvals.listRejected,
      pluginsFile: registryFileFor(values.db),
      cancelTask: {
        execute: async (command) =>
          (await startTasks()).tasks.cancelTask.execute(command),
      },
      waitForTask: {
        execute: async (query) =>
          (await startTasks()).tasks.waitForTask.execute(query),
      },
      sendMessage: tasks.sendMessage,
      findMessage: message.findMessage,
      gate: {
        decide: async (input) => (await startTasks()).gate.decide(input),
      },
      worktreesDir: values.worktrees,
    }),
    workflowViews,
    out: io.out,
    // Only the server repairs old steps (strip and VACUUM), once it holds the
    // lock (`start` in run.ts); a CLI command must never.
    ...(command === "serve" && {
      repair: () => store.repairSteps(io.err),
    }),
  };
  return {
    ctx,
    store,
    events,
    message,
    externalCallers,
    entities,
    startTasks,
  };
}
