// The stack's HTTP server: the app, the watch of the plugin registry that tells
// its pages, and the listening socket.

import { createApp } from "../adapters/in/http/app.ts";
import { listenLocal } from "../adapters/in/http/start.ts";
import { PrologAgentRuleReader } from "../adapters/out/swipl/prolog-agent-rule.reader.ts";
import { LiveAgentRegistry } from "../core/engine/live-agent.registry.ts";
import { watchRegistryFile } from "../features/plugins/adapters/in/timer/watch.ts";
import { agentPagesModule } from "./agent-pages.module.ts";
import { agentGateModule, gateQueriesModule } from "./gate.module.ts";
import { messageEntries } from "./message.module.ts";
import { metricsModule } from "./metrics.module.ts";
import { modelModule } from "./model.module.ts";
import type { StackOptions } from "./stack.ts";
import type { StackCore } from "./stack-core.ts";
import type { StackServices } from "./stack-services.ts";
import { turnModule } from "./turn.module.ts";
import { worktreeListModule } from "./worktree.module.ts";

export async function startHttp(
  core: StackCore,
  services: StackServices,
  opts: StackOptions,
) {
  const { store } = opts;
  const {
    clock,
    ids,
    events,
    message,
    externalCallers,
    entities,
    port,
    turns,
    token,
    sources,
  } = core;
  const {
    catalog,
    rulesDir,
    reachReader,
    explainedPolicy,
    ruleReader,
    tasks,
    approvals,
    toolUse,
    toolCalls,
    subscriptions,
    worktreesDir,
    features,
    workflowViews,
    threadReads,
    kept,
  } = services;
  // Follows the bus before the app and its features subscribe to anything.
  const liveAgents = new LiveAgentRegistry();
  liveAgents.follow(events);
  const messages = messageEntries({
    message,
    store,
    ...entities,
    events,
    ids,
  });
  const models = catalog && modelModule({ catalog });
  const { getAgentActivity, listTurnSteps } = turnModule(store.turnReader);
  const app = createApp({
    tables: store.dbTables,
    features,
    workflowViews,
    messages,
    tasks,
    subscriptions,
    authenticateExternalCaller: externalCallers.authenticate,
    ...entities,
    agentPages: agentPagesModule({
      ...entities,
      shapeRuns: store.shapeRuns,
      liveAgents,
      countQueuedMessages: messages.countQueuedMessages,
      listPendingApprovals: approvals.listPending,
      listPendingQuestions: tasks.listPendingQuestions,
      getAgentActivity,
      ...worktreeListModule({
        worktreesDir,
        listSpecs: entities.agents.listSpecs,
        findThreadTask: tasks.findThreadTask,
        ...kept,
        ...threadReads,
      }),
      ...agentGateModule({
        reachReader,
        agentRuleReader: new PrologAgentRuleReader(rulesDir),
      }),
      ...(models && { findModelKind: models.findModelKind }),
    }),
    listTurnSteps,
    token,
    port,
    ...(opts.noAuth && { noAuth: true }),
    events,
    turns,
    ...toolUse,
    ...toolCalls,
    clock,
    ids,
    approvals,
    metrics: metricsModule({
      reader: store.metricsReader,
      listAgentSpecs: entities.agents.listSpecs,
      clock,
    }),
    gateQueries: gateQueriesModule({
      store,
      clock,
      engine: { explained: explainedPolicy, rules: ruleReader },
    }),
    webhooks: sources.webhooks,
    ...(models && { models }),
    ...(opts.memoryDir !== undefined && { memoryRoot: opts.memoryDir }),
  });
  // The CLI writes the registry from another process: poll its mtime (ADR 0154).
  const stopPluginsWatch = opts.pluginsFile
    ? watchRegistryFile(opts.pluginsFile, events, clock)
    : () => {};
  const server = await listenLocal(app, port);
  return { server, stopPluginsWatch };
}
