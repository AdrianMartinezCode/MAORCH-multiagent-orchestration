// The server's app as the tests build it. `main/` wires the real one; a
// dependency the app gains is filled in here, not in every test (ADR 0206).

import {
  type AppDeps,
  createApp as app,
} from "../../src/adapters/in/http/app.ts";
import { GitWorkspaceGateway } from "../../src/adapters/out/git/git-workspace.gateway.ts";
import { defaultWorktreesDir } from "../../src/adapters/out/git/worktrees-dir.ts";
import { EventBus } from "../../src/adapters/out/memory/event-bus.ts";
import { RegistryToolOfferReader } from "../../src/adapters/out/registry/registry-tool-offer.reader.ts";
import { PrologAgentRuleReader } from "../../src/adapters/out/swipl/prolog-agent-rule.reader.ts";
import type {
  EntityDeps,
  TaskReads,
} from "../../src/core/engine/entity-use-cases.ts";
import { ListTurnToolsUseCase } from "../../src/core/engine/list-turn-tools/list-turn-tools.use-case.ts";
import { LiveAgentRegistry } from "../../src/core/engine/live-agent.registry.ts";
import { OpenTurnRegistry } from "../../src/core/engine/open-turn.registry.ts";
import type { RunningTurnRegistry } from "../../src/core/engine/running-turn.registry.ts";
import type { ActionPolicy } from "../../src/core/gate/ports/out/action.policy.ts";
import type { ExplainedActionPolicy } from "../../src/core/gate/ports/out/explained-action.policy.ts";
import type { ReachReader } from "../../src/core/gate/ports/out/reach.reader.ts";
import type { RuleReader } from "../../src/core/gate/ports/out/rule.reader.ts";
import { FindMessageUseCase } from "../../src/core/message/queries/find-message/find-message.use-case.ts";
import { RecordTaskEventUseCase } from "../../src/core/task/commands/record-task-event/record-task-event.use-case.ts";
import type { TaskWorkspaceGateway } from "../../src/core/task/ports/out/task-workspace.gateway.ts";
import type { ReactionReaderGateway } from "../../src/features/feedback/ports/out/reaction-reader.gateway.ts";
import { agentPagesModule } from "../../src/main/agent-pages.module.ts";
import { featureUseCases } from "../../src/main/features.ts";
import {
  agentGateModule,
  gateQueriesModule,
} from "../../src/main/gate.module.ts";
import { threadReadsModule } from "../../src/main/message.module.ts";
import { metricsModule } from "../../src/main/metrics.module.ts";
import type { Repositories } from "../../src/main/repositories.ts";
import {
  decideToolUseModule,
  toolCallModule,
} from "../../src/main/tool-call.module.ts";
import { turnModule } from "../../src/main/turn.module.ts";
import { workflowModule } from "../../src/main/workflow.module.ts";
import {
  keptAfterTimeoutModule,
  worktreeListModule,
} from "../../src/main/worktree.module.ts";
import { fsProject, projectDeps, type TestProject } from "./agents.ts";
import {
  approvalApi,
  cancellingPorts,
  chargeTaskApi,
  externalCallerApi,
  messageApi,
  noRunEngine,
  subscriptionsApi,
  taskApi,
} from "./tasks.ts";

/** The fields filled in from the project when a test gives none. */
type Filled =
  | "features"
  | "events"
  | "turns"
  | "agentPages"
  | "listTurnSteps"
  | "gateQueries"
  | "metrics"
  | "messages"
  | "decideToolUse"
  | "refuseToolUse"
  | "runToolCall"
  | "listTurnTools"
  | "tables"
  | "tasks"
  | "workflowViews"
  | "approvals"
  | "subscriptions"
  | "authenticateExternalCaller"
  | Exclude<keyof EntityDeps, "agentsDir">;

export function createApp({
  project: given,
  reachReader,
  rulesDir,
  explainedPolicy,
  ruleReader,
  ...deps
}: Omit<AppDeps, Filled> &
  Partial<Pick<AppDeps, Filled>> & {
    store: Repositories;
    gate: ActionPolicy;
    /** Also what the turn's tool calls and the features read of tasks. */
    tasks?: AppDeps["tasks"] & TaskReads;
    /** What the task use cases are built over; git on this machine by default. */
    workspace?: TaskWorkspaceGateway;
    /** Where the instances of the agent details live. */
    worktreesDir?: string;
    /** The running turns a cancel stops. */
    cancels?: RunningTurnRegistry;
    project?: TestProject;
    /** The plugin registry file `featureUseCases` is built with; none lists no plugins. */
    pluginsFile?: string;
    /** What `prologDeps` gives; `main` wires the ports over it. */
    reachReader: ReachReader;
    rulesDir?: string;
    explainedPolicy?: ExplainedActionPolicy;
    ruleReader?: RuleReader;
    reactionReader?: ReactionReaderGateway;
  }): ReturnType<typeof app> {
  // One bus for both, or what the use cases announce is lost.
  const events = deps.events ?? new EventBus();
  const project = given ?? fsProject(deps.agentsDir, [], deps.memoryRoot);
  const entities = { ...projectDeps(project), ...deps };
  const tasks =
    deps.tasks ??
    taskApi({
      store: deps.store,
      events,
      gate: deps.gate,
      project,
      workspace: deps.workspace ?? new GitWorkspaceGateway(),
      clock: deps.clock,
      ids: deps.ids,
      ...(deps.cancels && { cancels: deps.cancels }),
      ...(deps.taskPollMs !== undefined && { pollMs: deps.taskPollMs }),
    });
  const approvals =
    deps.approvals ??
    approvalApi({
      store: deps.store,
      events,
      clock: deps.clock,
      ids: deps.ids,
    });
  const features = featureUseCases({
    ...entities,
    events,
    findTaskChain: tasks.findTaskChain,
    findThreadTask: tasks.findThreadTask,
    listRecentTasks: tasks.listRecentTasks,
    listSubtasks: tasks.listSubtasks,
    listTaskEventsOfType: tasks.listTaskEventsOfType,
    recordTaskEvent: new RecordTaskEventUseCase(deps.store.tasks),
    listTasks: tasks.listTasks,
    ...cancellingPorts(deps.store, events),
    getTask: tasks.getTask,
    createTask: tasks.createTask,
    cancelTask: tasks.cancelTask,
    waitForTask: tasks.waitForTask,
    sendMessage: tasks.sendMessage,
    findMessage: new FindMessageUseCase(deps.store),
    chargeTask: chargeTaskApi(deps.store),
    listLatestTaskEvents: tasks.listLatestTaskEvents,
    listPendingApprovals: approvals.listPending,
    grantApproval: approvals.grant,
    listRejectedApprovals: approvals.listRejected,
    reactionReader: deps.reactionReader,
    runEngine: noRunEngine,
  });
  const toolUse = decideToolUseModule({
    store: deps.store,
    gate: deps.gate,
    approvals,
    tasks,
    events,
  });
  const liveAgents = new LiveAgentRegistry();
  liveAgents.follow(events);
  const messages = messageApi({
    ...entities,
    events,
    clock: deps.clock,
    ids: deps.ids,
  });
  const { getAgentActivity, listTurnSteps } = turnModule(deps.store.turnReader);
  const toolOffers = new RegistryToolOfferReader(deps.store);
  return app({
    listTurnTools: deps.listTurnTools ?? new ListTurnToolsUseCase(toolOffers),
    turns: deps.turns ?? new OpenTurnRegistry(deps.ids),
    tables: deps.store.dbTables,
    agentPages: agentPagesModule({
      ...entities,
      shapeRuns: deps.store.shapeRuns,
      liveAgents,
      countQueuedMessages: messages.countQueuedMessages,
      listPendingApprovals: approvals.listPending,
      listPendingQuestions: tasks.listPendingQuestions,
      getAgentActivity,
      ...worktreeListModule({
        worktreesDir:
          deps.worktreesDir ?? defaultWorktreesDir(entities.agentsDir),
        listSpecs: entities.agents.listSpecs,
        findThreadTask: tasks.findThreadTask,
        ...keptAfterTimeoutModule(tasks),
        ...threadReadsModule(deps.store),
      }),
      ...agentGateModule({
        reachReader,
        agentRuleReader: new PrologAgentRuleReader(rulesDir),
      }),
      ...(deps.models && { findModelKind: deps.models.findModelKind }),
    }),
    listTurnSteps,
    features,
    ...entities,
    events,
    workflowViews:
      deps.workflowViews ??
      workflowModule({ store: deps.store, agents: entities.agents }),
    metrics:
      deps.metrics ??
      metricsModule({
        reader: deps.store.metricsReader,
        listAgentSpecs: entities.agents.listSpecs,
        clock: deps.clock,
      }),
    gateQueries:
      deps.gateQueries ??
      gateQueriesModule({
        store: deps.store,
        clock: deps.clock,
        engine:
          explainedPolicy && ruleReader
            ? { explained: explainedPolicy, rules: ruleReader }
            : null,
      }),
    messages: deps.messages ?? messages,
    subscriptions:
      deps.subscriptions ??
      subscriptionsApi(
        deps.store,
        entities.agents.exists,
        deps.clock,
        tasks.createTask,
      ),
    authenticateExternalCaller:
      deps.authenticateExternalCaller ??
      externalCallerApi(deps.store, deps.clock, deps.ids).authenticate,
    approvals,
    decideToolUse: deps.decideToolUse ?? toolUse.decideToolUse,
    refuseToolUse: deps.refuseToolUse ?? toolUse.refuseToolUse,
    runToolCall:
      deps.runToolCall ??
      toolCallModule({
        ...entities,
        features: deps.features ?? features,
        tasks,
        gate: deps.gate,
        auditLog: deps.store,
        approvals,
        ids: deps.ids,
        clock: deps.clock,
        events,
        toolOffers,
      }).runToolCall,
    tasks,
  });
}
