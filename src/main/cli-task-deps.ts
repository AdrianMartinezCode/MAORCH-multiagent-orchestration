// What a command of the CLI that starts tasks builds on first use: the gate and
// the task use cases, beside the modules every command has.
import { join } from "node:path";
import { gitWorkspace } from "../adapters/out/git/git-workspace.gateway.ts";
import { EventBus } from "../adapters/out/memory/event-bus.ts";
import { PrologEngine } from "../adapters/out/swipl/engine.ts";
import { systemIds } from "../adapters/out/system/ids.ts";
import { systemClock } from "../adapters/out/system/system-clock.ts";
import type { ActionPolicy } from "../core/gate/ports/out/action.policy.ts";
import type { FeatureDeps } from "../features/feature-deps.ts";
import { ListLoadableRootsQuery } from "../features/plugins/queries/list-loadable-roots/list-loadable-roots.query.ts";
import type { entitiesOf } from "./cli-entities.ts";
import { prologDeps } from "./deps.ts";
import type { CancellingModule } from "./engine.module.ts";
import type { ExternalCallerModule } from "./external-caller.module.ts";
import { gateModule } from "./gate.module.ts";
import type { QuestionModule } from "./question.module.ts";
import type { ServerContext } from "./run.ts";

import { subscriptionModule } from "./subscription.module.ts";
import { taskModule } from "./task.module.ts";
import type { TaskLifecycleModule } from "./task-lifecycle.module.ts";
import { workflowModule } from "./workflow.module.ts";

/** What the first command that starts work builds: the features' deps and the gate. */
export type StartedTasks = FeatureDeps & { gate: ActionPolicy };

/**
 * The task use cases and the gate of the database and its registered plugins, for a
 * command that starts tasks. The tasks run in a `serve` on the same database.
 */
export async function taskDeps({
  store,
  tasks,
  approvals,
  externalCallers,
  entities,
  features,
}: Pick<ServerContext, "store" | "features"> & {
  approvals: FeatureDeps["approvals"];
  externalCallers: ExternalCallerModule;
  tasks: TaskLifecycleModule & QuestionModule & CancellingModule;
  entities: ReturnType<typeof entitiesOf>;
}): Promise<StartedTasks> {
  const { agentsDir } = entities;
  const { serverRoot } = entities.projectRoot;
  // Throws on an unreadable registry: no task starts without its plugins' rules.
  const plugins = entities.listLoadableRoots.execute(
    new ListLoadableRootsQuery(),
  );
  const { gate } = prologDeps({
    engine: await PrologEngine.start(),
    rulesDir: join(serverRoot, "rules"),
    agentsDir,
    plugins,
    granted: (agent, key) => store.approvals.grantFor(agent, key) !== null,
  });
  // No listeners here, as above.
  const taskUseCases = taskModule({
    lifecycle: tasks,
    store,
    ...gateModule({ gate, store }),
    listAgents: entities.agents.list,
    resolveTaskTarget: entities.agents.resolveTaskTarget,
    findAgent: entities.agents.find,
    projectRoot: entities.projectRoot,
    workspace: gitWorkspace,
    clock: systemClock,
    ids: systemIds,
    events: new EventBus(),
  });
  return {
    features,
    approvals,
    workflowViews: workflowModule({
      store,
      workflows: entities.workflows,
      agentsDir: entities.agentsDir,
      listSubtasks: tasks.listSubtasks,
    }),
    subscriptions: subscriptionModule({
      findTaskChain: tasks.findTaskChain,
      store,
      clock: systemClock,
      checkAgentExists: entities.agents.exists,
      createTask: taskUseCases.createTask,
      getLatestCursor: taskUseCases.getLatestCursor,
      listTasks: taskUseCases.listTasks,
      listPendingApprovals: approvals.listPending,
      listPendingQuestions: tasks.listPendingQuestions,
    }),
    authenticateExternalCaller: externalCallers.authenticate,
    ...entities,
    tasks: {
      ...taskUseCases,
      cancelThread: tasks.cancelThread,
      stopTask: tasks.stopTask,
      answerQuestion: tasks.answerQuestion,
      confirmAnswer: tasks.confirmAnswer,
      relayAnswer: tasks.relayAnswer,
      listPendingQuestions: tasks.listPendingQuestions,
    },
    clock: systemClock,
    gate,
  };
}
