import { join } from "node:path";
import { createApp } from "../adapters/in/http/app.ts";
import { freePort, listenLocal } from "../adapters/in/http/start.ts";
import { startSweeps } from "../adapters/in/timer/sweep-worktrees.ts";
import type { AntigravitySettings } from "../adapters/out/antigravity/antigravity.runner.ts";
import { McpCapabilityGateway } from "../adapters/out/capabilities/session.ts";
import type { ClaudeCliSettings } from "../adapters/out/claude/claude-cli.runner.ts";
import type { QueryFn } from "../adapters/out/claude/claude-sdk.runner.ts";
import { loadAllAgents } from "../adapters/out/definitions/agents.ts";
import {
  addAgentSources,
  addPluginSources,
  loadSources,
} from "../adapters/out/definitions/sources.ts";
import { GitTaskBranchReader } from "../adapters/out/git/git-task-branch.reader.ts";
import { gitWorkspace } from "../adapters/out/git/git-workspace.gateway.ts";
import type { Gh } from "../adapters/out/git/sweep-exec.ts";
import { defaultWorktreesDir } from "../adapters/out/git/worktrees-dir.ts";
import { EventBus } from "../adapters/out/memory/event-bus.ts";
import type { CatalogModelGatewayFactory } from "../adapters/out/models/catalog-model-gateway.factory.ts";
import { PrologEngine } from "../adapters/out/swipl/engine.ts";
import { PrologAgentRuleReader } from "../adapters/out/swipl/prolog-agent-rule.reader.ts";
import { systemClock } from "../adapters/out/system/clock.ts";
import { systemIds } from "../adapters/out/system/ids.ts";
import type { RunnerName } from "../core/agent/domain/model/agent-spec.ts";
import { FindAgentQuery } from "../core/agent/queries/find-agent/find-agent.query.ts";
import { ListAgentSpecsQuery } from "../core/agent/queries/list-agent-specs/list-agent-specs.query.ts";
import type { DispatcherProcess } from "../core/engine/dispatcher.process.ts";
import { OpenTurnRegistry } from "../core/engine/open-turn.registry.ts";
import { RunningTurnRegistry } from "../core/engine/running-turn.registry.ts";
import { STALL_MINUTES_DEFAULT } from "../core/engine/watchdog.process.ts";
import { TraceSettings } from "../core/gate/domain/model/trace-settings.ts";
import { DismissAllStaleWaitsCommand } from "../core/message/commands/dismiss-all-stale-waits/dismiss-all-stale-waits.command.ts";
import type { ModelGatewayFactory } from "../core/model/ports/out/model-gateway.factory.ts";
import {
  corePluginRoot,
  type PluginRoot,
} from "../core/plugin/domain/model/plugin-root.ts";
import type { Clock } from "../core/shared/clock.ts";
import type { IdGenerator } from "../core/shared/id.generator.ts";
import { RecordTaskToolCallCommand } from "../core/task/commands/record-task-tool-call/record-task-tool-call.command.ts";
import type { TurnOutcome } from "../core/turn/domain/model/turn.ts";
import type { AgentRunner } from "../core/turn/ports/out/agent.runner.ts";
import { adapterRegistry } from "../features/adapter-registry.ts";
import type { NoteReviewerGateway } from "../features/feedback/ports/out/note-reviewer.gateway.ts";
import type { ReactionReaderGateway } from "../features/feedback/ports/out/reaction-reader.gateway.ts";
import { watchRegistryFile } from "../features/plugins/adapters/in/timer/watch.ts";
import type { ListLoadableRootsPort } from "../features/plugins/ports/in/list-loadable-roots.port.ts";
import { ListLoadableRootsQuery } from "../features/plugins/queries/list-loadable-roots/list-loadable-roots.query.ts";
import type { Store } from "../ports/store/store.ts";
import { approvalModule } from "./approval.module.ts";
import { entityDeps, prologDeps } from "./deps.ts";
import {
  cancellingModule,
  codeRunnerModule,
  decideToolUseModule,
  dispatcherProcess,
  engineModule,
  nativeRunnerModule,
  toolCallModule,
  watchdogProcess,
} from "./engine.module.ts";
import { externalCallerModule } from "./external-caller.module.ts";
import { featureUseCases, wireFeatures } from "./features.ts";
import {
  agentGateModule,
  gateModule,
  gateQueriesModule,
} from "./gate.module.ts";
import { headlessRunnersModule } from "./headless-runners.module.ts";
import {
  messageEntries,
  messageModule,
  threadReadsModule,
} from "./message.module.ts";
import { metricsModule } from "./metrics.module.ts";
import { modelCatalogOf, modelModule } from "./model.module.ts";
import { pluginRootModule } from "./plugin-root.module.ts";
import { questionModule } from "./question.module.ts";
import { readsModule } from "./reads.module.ts";
import { scheduleModule } from "./schedule.module.ts";
import { subscriptionModule } from "./subscription.module.ts";
import { taskModule } from "./task.module.ts";
import { taskLifecycleModule } from "./task-lifecycle.module.ts";
import { turnModule } from "./turn.module.ts";
import { workflowModule } from "./workflow.module.ts";
import {
  keptAfterTimeoutModule,
  worktreeListModule,
  worktreeSweepModule,
} from "./worktree.module.ts";

export type StackOptions = {
  store: Store;
  agentsDir: string;
  /** Plugin roots loaded besides core (ADR 0154); the registry fills it later, tests pass it now. */
  pluginRoots?: readonly PluginRoot[];
  /**
   * The plugin registry file `GET /api/plugins` lists and the server watches
   * for `plugins_changed` (ADR 0154). None, as in the sandbox scripts: no plugins.
   */
  pluginsFile?: string;
  /**
   * What reads reactions and reviews proposed notes with the `claude` command
   * (ADR 0172, 0184). None, as in tests and the sandbox scripts: nothing is
   * read and every note goes to the human.
   */
  reactionReader?: ReactionReaderGateway;
  noteReviewer?: NoteReviewerGateway;
  /** Prolog rules; defaults to `rules/` next to the agents folder. */
  rulesDir?: string;
  /** Outside event sources; defaults to `config/events.json` next to the agents folder. */
  eventsConfig?: string;
  /** Where webhook secrets are read from; defaults to `process.env`. */
  env?: NodeJS.ProcessEnv;
  /** Problems worth a line on stderr (bad source entries); defaults to stderr. */
  warn?: (line: string) => void;
  /** 0 lets the OS pick a free port. */
  port: number;
  /** The page and the API need no token from local requests (ADR 0083). */
  noAuth?: boolean;
  onTurn?: (outcome: TurnOutcome) => void;
  /** Model lookup for native agents; defaults to the catalog. */
  models?: ModelGatewayFactory;
  /** Models, chains and routers (ADR 0062); defaults to `modelsConfig` unless `models` is given. */
  catalog?: CatalogModelGatewayFactory;
  /** Defaults to `config/models.json`. */
  modelsConfig?: string;
  /** Overrides for the Claude Code runner (tests pass a fake `bin` and `env`). */
  claude?: Partial<
    Pick<ClaudeCliSettings, "bin" | "env" | "timeoutMs" | "worktreesDir">
  >;
  /** Overrides for the Antigravity runner; a test must pass a fake `bin`. */
  antigravity?: Partial<
    Pick<AntigravitySettings, "bin" | "env" | "home" | "timeoutMs">
  >;
  /** The Agent SDK's query(); tests pass a fake (ADR 0068). */
  query?: QueryFn;
  /** Minutes without progress before a task stalls; 0 turns the watchdog off (ADR 0117). */
  stallMinutes?: number;
  /** Turns the dispatcher runs at once; the watchdog waits while all are busy. */
  parallel?: number;
  /** Where agents' notes live; defaults to `data/memory` under the process root (ADR 0125). */
  memoryDir?: string;
  /**
   * Given: the worktree and branch sweep runs at start and hourly, with its
   * report in `dataDir`. None: nothing is ever swept.
   */
  sweep?: { dataDir: string; gh?: Gh };
  /** Time and timers for the engine; defaults to the system clock. */
  clock?: Clock;
  /** Ids and tokens for the engine; defaults to the system ones. */
  ids?: IdGenerator;
};

export type Stack = {
  dispatcher: DispatcherProcess;
  /** Fires due schedules (ADR 0038); the poll loop calls it each tick. */
  fireSchedules: (now?: Date) => number;
  port: number;
  token: string;
  close: () => Promise<void>;
};

/**
 * The server and the dispatcher with both runners, sharing one event bus and
 * one turn registry: Claude Code turns call this server's `/gate` and `/mcp`.
 * Worktrees go in `data/worktrees` next to the agents folder. One Prolog
 * engine decides for every caller: native turns, `/gate` and agentbus.
 */
export async function startStack(opts: StackOptions): Promise<Stack> {
  const { store, agentsDir } = opts;
  wireFeatures();
  const clock = opts.clock ?? systemClock;
  const ids = opts.ids ?? systemIds;
  const warn =
    opts.warn ?? ((line: string) => process.stderr.write(`${line}\n`));
  const events = new EventBus();
  const reads = readsModule(store);
  const message = messageModule({ store, reads, events, clock, ids });
  const externalCallers = externalCallerModule({ store, clock, ids });
  const lifecycle = taskLifecycleModule({
    store,
    reads,
    events,
    clock,
    message,
    // `entities` is built below, and read only when a turn times out.
    taskBranches: new GitTaskBranchReader((id) =>
      entities.agents.find.execute(new FindAgentQuery(id)),
    ),
  });
  // The given roots, then the registry's loadable ones with their trusted hash;
  // read on every load, so add, remove, enable and trust apply without a restart.
  const listLoadableRoots =
    opts.pluginsFile === undefined
      ? undefined
      : pluginRootModule({
          file: opts.pluginsFile,
          serverRoot: corePluginRoot(agentsDir).serverRoot,
        }).listLoadableRoots;
  const pluginRoots = registryRoots({
    fixed: opts.pluginRoots ?? [],
    listLoadableRoots,
    warn,
  });
  const entities = entityDeps(agentsDir, pluginRoots, opts.memoryDir);
  const workspace = gitWorkspace;
  const capabilities = new McpCapabilityGateway();
  const port = opts.port === 0 ? await freePort() : opts.port;
  events.subscribe((e) => {
    if (e.type !== "tool_result") return;
    lifecycle.recordTaskToolCall.execute(
      new RecordTaskToolCallCommand(
        e.messageId,
        e.agent,
        e.call,
        e.decision,
        e.parent,
      ),
    );
  });
  const turns = new OpenTurnRegistry(ids);
  const cancels = new RunningTurnRegistry(clock);
  cancels.follow(events);
  const token = ids.token();
  const { serverRoot } = entities.projectRoot;
  // config/events.json, then each agent's own events.json (ADR 0085), then
  // those of the plugins whose code is trusted and current (ADR 0154).
  const sources = addPluginSources(
    addAgentSources(
      loadSources(
        opts.eventsConfig ?? join(serverRoot, "config", "events.json"),
        opts.env,
      ),
      agentsDir,
      opts.env,
    ),
    pluginRoots,
    opts.env,
  );
  for (const error of sources.errors) warn(error);
  // What ended tasks left waiting for the human, once per start (ADR 0093).
  const stale = message.dismissAllStaleWaits.execute(
    new DismissAllStaleWaitsCommand(),
  );
  if (stale.approvals.length + stale.questions.length > 0) {
    warn(
      `dismissed ${stale.approvals.length} stale approval(s), ${stale.questions.length} question(s)`,
    );
  }
  let { catalog, models } = opts;
  if (!models) {
    catalog ??= modelCatalogOf(opts.modelsConfig, clock, opts.env);
    models = catalog;
  }
  const rulesDir = opts.rulesDir ?? join(serverRoot, "rules");
  const { gate, reachReader, explainedPolicy, ruleReader } = prologDeps({
    engine: await PrologEngine.start(),
    rulesDir,
    agentsDir,
    plugins: pluginRoots,
    granted: (agent, key) => store.approvals.grantFor(agent, key) !== null,
    // Read on each decision, so a changed setting applies to the next one (ADR 0153).
    traceMode: (agent) =>
      TraceSettings.modeFor(store.traceSettings.get(), agent),
  });
  const tasks = {
    ...taskModule({
      lifecycle,
      store,
      ...gateModule({ gate, store }),
      listAgents: entities.agents.list,
      resolveTaskTarget: entities.agents.resolveTaskTarget,
      findAgent: entities.agents.find,
      projectRoot: entities.projectRoot,
      workspace,
      clock,
      ids,
      events,
    }),
    ...questionModule({
      store,
      reads,
      events,
      clock,
      message,
      externalCallers,
    }),
    ...cancellingModule({ ...lifecycle, store, cancels, events }),
  };
  const approvals = approvalModule({
    store,
    reads,
    events,
    clock,
    ids,
    message,
    externalCallers,
  });
  const toolUse = decideToolUseModule({
    store,
    gate,
    approvals,
    tasks,
    events,
  });
  const subscriptions = subscriptionModule({
    findTaskChain: tasks.findTaskChain,
    store,
    clock,
    checkAgentExists: entities.agents.exists,
    createTask: tasks.createTask,
    getLatestCursor: tasks.getLatestCursor,
    listTasks: tasks.listTasks,
    listPendingApprovals: approvals.listPending,
    listPendingQuestions: tasks.listPendingQuestions,
  });
  const worktreesDir =
    opts.claude?.worktreesDir ?? defaultWorktreesDir(agentsDir);
  const features = featureUseCases({
    store,
    ...entities,
    clock,
    ids,
    events,
    findTaskChain: tasks.findTaskChain,
    findThreadTask: tasks.findThreadTask,
    listRecentTasks: tasks.listRecentTasks,
    listSubtasks: tasks.listSubtasks,
    listTaskEventsOfType: tasks.listTaskEventsOfType,
    recordTaskEvent: tasks.recordTaskEvent,
    listTasks: tasks.listTasks,
    applyTaskChanges: lifecycle.applyTaskChanges,
    announceEndedThreads: lifecycle.announceEndedThreads,
    getTask: tasks.getTask,
    createTask: tasks.createTask,
    chargeTask: tasks.chargeTask,
    listLatestTaskEvents: tasks.listLatestTaskEvents,
    listPendingApprovals: approvals.listPending,
    grantApproval: approvals.grant,
    listRejectedApprovals: approvals.listRejected,
    reactionReader: opts.reactionReader,
    noteReviewer: opts.noteReviewer,
    ...(opts.memoryDir !== undefined && { memoryRoot: opts.memoryDir }),
    ...(opts.pluginsFile !== undefined && { pluginsFile: opts.pluginsFile }),
    ...(listLoadableRoots && { listLoadableRoots }),
    cancelTask: tasks.cancelTask,
    waitForTask: tasks.waitForTask,
    sendMessage: lifecycle.sendMessage,
    gate,
    worktreesDir,
    parallel: opts.parallel,
  });
  const workflowViews = workflowModule({
    listSubtasks: tasks.listSubtasks,
    store,
    workflows: entities.workflows,
    agentsDir,
  });
  const threadReads = threadReadsModule(store);
  const kept = keptAfterTimeoutModule(tasks);
  const app = createApp({
    store,
    features,
    workflowViews,
    messages: messageEntries({
      message,
      store,
      ...entities,
      events,
      ids,
    }),
    tasks,
    subscriptions,
    authenticateExternalCaller: externalCallers.authenticate,
    ...entities,
    ...worktreeListModule({
      worktreesDir,
      listSpecs: entities.agents.listSpecs,
      findThreadTask: tasks.findThreadTask,
      ...kept,
      ...threadReads,
    }),
    token,
    port,
    ...(opts.noAuth && { noAuth: true }),
    events,
    turns,
    ...toolUse,
    clock,
    ids,
    gate,
    approvals,
    ...agentGateModule({
      reachReader,
      agentRuleReader: new PrologAgentRuleReader(rulesDir),
    }),
    ...turnModule(store.turnReader),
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
    ...(catalog && { models: modelModule({ catalog }) }),
    ...(opts.memoryDir !== undefined && { memoryRoot: opts.memoryDir }),
  });
  // The CLI writes the registry from another process: poll its mtime (ADR 0154).
  const stopPluginsWatch = opts.pluginsFile
    ? watchRegistryFile(opts.pluginsFile, events, clock)
    : () => {};
  const server = await listenLocal(app, port);

  const runnerTasks = {
    ...tasks,
    ...engineModule({ ...tasks, store, events }),
  };
  const toolCalls = toolCallModule({
    features,
    tasks: runnerTasks,
    gate,
    approvals,
    ...entities,
    ids,
    clock,
    events,
  });
  const { native } = nativeRunnerModule({
    store,
    tasks: runnerTasks,
    ...toolCalls,
    capabilities,
    // Adapters are built on first use and reused, so chains share health.
    models,
    clock,
    events,
  });
  const claudeSettings = { port, ...opts.claude, worktreesDir };
  // One runner per runner kind (ADR 0081).
  const runners: Record<RunnerName, AgentRunner> = {
    native,
    ...headlessRunnersModule(
      { store, tasks: runnerTasks, turns, ...toolUse, clock, events },
      {
        claudeCli: claudeSettings,
        claudeSdk: {
          ...claudeSettings,
          ...(opts.query && { query: opts.query }),
        },
        antigravity: { port, ...opts.antigravity, worktreesDir },
      },
    ),
    ...codeRunnerModule({
      store,
      tasks: runnerTasks,
      ...toolCalls,
      ids,
      clock,
    }),
  };
  // Read on every call, so an edited agent.md applies at the next one.
  const specs = () =>
    entities.agents.listSpecs.execute(new ListAgentSpecsQuery());
  const dispatcher = dispatcherProcess({
    store,
    tasks: runnerTasks,
    agents: (id) =>
      loadAllAgents(agentsDir, pluginRoots, opts.memoryDir).find(
        (a) => a.id === id,
      ),
    instantiated: () =>
      specs().flatMap((s) => (s.kind === "instantiated" ? [s.id] : [])),
    taskLimits: () =>
      Object.fromEntries(
        specs().flatMap((s) =>
          s.maxConcurrentTasks ? [[s.id, s.maxConcurrentTasks]] : [],
        ),
      ),
    runners,
    gate,
    clock,
    events,
    cancels,
    ...(opts.onTurn && { onTurn: opts.onTurn }),
  });
  // What each feature does once at start, such as marking dead eval runs (E3).
  for (const { run } of adapterRegistry.starts) {
    run({
      features,
      tasks,
      approvals,
      workflowViews,
      subscriptions,
      authenticateExternalCaller: externalCallers.authenticate,
      ...entities,
      clock,
      events,
    });
  }
  // Tasks whose work stopped moving are resumed once or failed (ADR 0117).
  const watchdog = watchdogProcess({
    store,
    tasks,
    cancels,
    clock,
    events,
    stallMs: (opts.stallMinutes ?? STALL_MINUTES_DEFAULT) * 60_000,
    parallel: opts.parallel ?? Number.POSITIVE_INFINITY,
    holding: () => dispatcher.holding,
  });
  const stopWatchdog = watchdog.start();
  const sweeps =
    opts.sweep &&
    worktreeSweepModule({
      ...tasks,
      ...kept,
      ...threadReads,
      listSpecs: entities.agents.listSpecs,
      worktreesDir,
      ...opts.sweep,
      clock,
    });
  const stopSweeps = sweeps
    ? startSweeps({
        sweepWorktrees: sweeps.sweepWorktrees,
        clock,
        warn,
      })
    : async () => {};
  const schedules = scheduleModule({
    store,
    events,
    clock,
    ids,
    checkAgentExists: entities.agents.exists,
    sendMessage: message.sendMessage,
    warn,
  });
  return {
    dispatcher,
    fireSchedules: (now) => schedules.fire(sources.schedules, now),
    port,
    token,
    close: async () => {
      stopWatchdog();
      stopPluginsWatch();
      // Aborted at once; awaited last, so nothing is removed once closed.
      const swept = stopSweeps();
      await server.close();
      await swept;
    },
  };
}

/**
 * The plugin roots the stack loads: `fixed`, then the registry's enabled,
 * unbroken plugins (E2). An unreadable registry file loads none of them and is
 * reported once per message, so one bad file does not stop core.
 */
function registryRoots(opts: {
  fixed: readonly PluginRoot[];
  listLoadableRoots: ListLoadableRootsPort | undefined;
  warn: (line: string) => void;
}): () => readonly PluginRoot[] {
  const { fixed, listLoadableRoots } = opts;
  if (!listLoadableRoots) return () => fixed;
  let reported = "";
  return () => {
    try {
      return [
        ...fixed,
        ...listLoadableRoots.execute(new ListLoadableRootsQuery()),
      ];
    } catch (err) {
      const message = (err as Error).message;
      if (message !== reported) opts.warn(message);
      reported = message;
      return fixed;
    }
  };
}
