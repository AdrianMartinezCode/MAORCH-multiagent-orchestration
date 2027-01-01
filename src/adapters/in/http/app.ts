import { Hono } from "hono";
import type { DecideToolUsePort } from "../../../core/engine/decide-tool-use/decide-tool-use.port.ts";
import type {
  ApprovalUseCases,
  EntityDeps,
  TaskReads,
  ThreadContextReads,
} from "../../../core/engine/entity-use-cases.ts";
import { OpenTurnRegistry } from "../../../core/engine/open-turn.registry.ts";
import type { RunningTurnRegistry } from "../../../core/engine/running-turn.registry.ts";
import type { AuthenticateExternalCallerPort } from "../../../core/external-caller/ports/in/authenticate-external-caller.port.ts";
import type { GetAgentRulesPort } from "../../../core/gate/ports/in/get-agent-rules.port.ts";
import type { ListReachableAgentsPort } from "../../../core/gate/ports/in/list-reachable-agents.port.ts";
import type { ActionPolicy } from "../../../core/gate/ports/out/action.policy.ts";
import type { CountQueuedMessagesPort } from "../../../core/message/ports/in/count-queued-messages.port.ts";
import type { PostHumanMessagePort } from "../../../core/message/ports/in/post-human-message.port.ts";
import type { PostWebhookMessagePort } from "../../../core/message/ports/in/post-webhook-message.port.ts";
import type { ThreadReader } from "../../../core/message/ports/out/thread.reader.ts";
import type { FindModelKindPort } from "../../../core/model/ports/in/find-model-kind.port.ts";
import type { GetModelCatalogPort } from "../../../core/model/ports/in/get-model-catalog.port.ts";
import type { Webhook } from "../../../core/schedule/domain/model/event-sources.ts";
import type { Clock } from "../../../core/shared/clock.ts";
import type { EventPublisher } from "../../../core/shared/event.publisher.ts";
import type { EventSubscriber } from "../../../core/shared/event.subscriber.ts";
import type { IdGenerator } from "../../../core/shared/id.generator.ts";
import { isSessionId } from "../../../core/subscription/domain/model/subscription.ts";
import {
  type AgentRun,
  type LiveTurn,
  stateAfter,
  trackLiveTurns,
} from "../../../core/turn/domain/model/live-turn.ts";
import type { GetAgentActivityPort } from "../../../core/turn/ports/in/get-agent-activity.port.ts";
import type { ListTurnStepsPort } from "../../../core/turn/ports/in/list-turn-steps.port.ts";
import { adapterRegistry } from "../../../features/adapter-registry.ts";
import type {
  FeatureDeps,
  FeatureStore,
  FeatureSubscriptions,
  FeatureWorkflowViews,
} from "../../../features/feature-deps.ts";
import type { FeatureUseCases } from "../../../features/types.ts";
import type { DbBrowser } from "../../../ports/store/browse.ts";
import type { LogQueries } from "../../../ports/store/log.ts";
import type { MetricsQueries } from "../../../ports/store/metrics.ts";
import type { Repositories } from "../../../ports/store/store.ts";
import type { Workspace } from "../../../ports/workspace.ts";
import { gitWorkspace } from "../../out/git/workspace.ts";
import { EventBus } from "../../out/memory/event-bus.ts";
import { handleExternal } from "../mcp/external.ts";
import type { NoticePorts } from "../mcp/subscription/subscription.tools.ts";
import { handleAgentbus } from "../mcp/turn/server.ts";
import { agentRoutes } from "./agent/agent.routes.ts";
import { bearer, externalCaller, localAccess } from "./auth.ts";
import { dbRoutes } from "./db-route.ts";
import { mapErrors } from "./error.mapper.ts";
import { type GatePorts, gateRoutes } from "./gate/gate.routes.ts";
import { cancelThreadRoute } from "./message/cancel-thread.route.ts";
import {
  postMessageRoute,
  postWebhookMessageRoute,
  type ThreadPorts,
  threadRoutes,
} from "./message/message.routes.ts";
import { metricsRoutes } from "./metrics-route.ts";
import { getModelCatalogRoute } from "./model/get-model-catalog.route.ts";
import { slowRequests } from "./slow-request.ts";
import { liveEvents } from "./sse.ts";
import {
  type SubscriptionRoutePorts,
  subscriptionRoutes,
} from "./subscription/subscription.routes.ts";
import { decideAntigravityToolUseRoute } from "./turn/decide-antigravity-tool-use.route.ts";
import { decideToolUseRoute } from "./turn/decide-tool-use.route.ts";
import { webRoutes } from "./web.ts";

/** Every port the page and the API read: the service's, and the query ports. */
export type AppStore = FeatureStore &
  Pick<Repositories, "turns"> &
  ThreadReader &
  MetricsQueries &
  DbBrowser &
  LogQueries;

export type AppDeps = {
  store: AppStore;
  /** The use cases of the features. */
  features: FeatureUseCases;
  workflowViews: FeatureWorkflowViews;
  /** What the entry points ask about messages and threads, built in `main/`. */
  messages: ThreadPorts & {
    postHumanMessage: PostHumanMessagePort;
    postWebhookMessage: PostWebhookMessagePort;
    countQueuedMessages: CountQueuedMessagesPort;
  };
  /** The features' task ports, and the reads the tools of an agentbus turn use. */
  tasks: FeatureDeps["tasks"] & TaskReads & ThreadContextReads;
  agentsDir: string;
  token: string;
  port: number;
  /** The page and the API need no token from local requests (ADR 0083). */
  noAuth?: boolean;
  events?: EventPublisher & EventSubscriber;
  /** Claude Code turns in progress; `/gate` and `/mcp` accept only their tokens. */
  turns?: OpenTurnRegistry;
  /** What `POST /gate` and `/gate/antigravity` ask. */
  decideToolUse: DecideToolUsePort;
  gate: ActionPolicy;
  /** The use cases about approvals, built in `main/`. */
  approvals: ApprovalUseCases;
  /** Checks an outside caller's token, for its own routes (ADR 0066). */
  authenticateExternalCaller: AuthenticateExternalCallerPort;
  /** What outside sessions follow and are told (ADR 0118). */
  subscriptions: FeatureSubscriptions & NoticePorts & SubscriptionRoutePorts;
  /** Times the task and notice waits. */
  clock: Clock;
  /** Makes thread, task and turn ids, and checks tokens. */
  ids: IdGenerator;
  /** Normalises the folder a new task names; git on this machine by default. */
  workspace?: Workspace;
  /** Whom each agent can reach, by message and by task (ADR 0033, 0104). */
  listReachableAgents: ListReachableAgentsPort;
  /** An agent's facts and the rule files, listed in agent details (ADR 0045). */
  getAgentRules: GetAgentRulesPort;
  /** An agent's sessions, pending work and recent turns, built in `main/`. */
  getAgentActivity: GetAgentActivityPort;
  listTurnSteps: ListTurnStepsPort;
  /** Webhook sources from `config/events.json` (ADR 0038); none by default. */
  webhooks?: Map<string, Webhook>;
  /** The built page; `dist/web` by default (ADR 0041). */
  webDir?: string;
  /** Where Claude worktrees live, listed as instances in agent details; default `data/worktrees` next to the agents folder. */
  worktreesDir?: string;
  /** Running turns, so cancelling a thread stops them (ADR 0058). */
  cancels?: RunningTurnRegistry;
  /** Models, chains and routers with their health (ADR 0062). */
  models?: {
    getModelCatalog: GetModelCatalogPort;
    findModelKind: FindModelKindPort;
  };
  /** How often task streams poll the store; tests make it short (ADR 0070). */
  taskPollMs?: number;
  /** Where agents' notes live; default `data/memory` under the process root (ADR 0125). */
  memoryRoot?: string;
  /** The plugin registry file, listed by `GET /api/plugins` (ADR 0154); none lists no plugins. */
  pluginsFile?: string;
  /** The gate's decisions, rules and trace settings (ADR 0153), built in `main/`. */
  gateQueries: GatePorts;
  /** Where the slow request warning goes; stderr by default. */
  warn?: (line: string) => void;
  /** Milliseconds after which a request is slow; 1000 by default, tests make it short. */
  slowRequestMs?: number;
} & EntityDeps;

/**
 * Paths that check their own token instead of the page token: per-turn
 * tokens for Claude Code turns (ADR 0021), an outside caller's for
 * `/mcp/external` (ADR 0066).
 */
const TURN_PATHS = [
  "/gate",
  "/gate/antigravity",
  "/mcp",
  "/mcp/external",
  "/external/stream",
  "/external/notices",
  "/external/subscriptions",
  "/external/reactions",
];

/** The HTTP API. Pure Hono: tests call `app.request()` without opening a port. */
export function createApp(deps: AppDeps): Hono {
  const { store, agentsDir, memoryRoot } = deps;
  const entities: EntityDeps = {
    agents: deps.agents,
    listPlugins: deps.listPlugins,
    workflows: deps.workflows,
    readWorkflow: deps.readWorkflow,
    projectRoot: deps.projectRoot,
    agentsDir,
  };
  const withMemory = memoryRoot !== undefined ? { memoryRoot } : {};
  const events = deps.events ?? new EventBus();
  const turns = deps.turns ?? new OpenTurnRegistry(deps.ids);
  const { gate } = deps;
  const workspace = deps.workspace ?? gitWorkspace;
  // The server's view of each agent, kept current from live events.
  const runs = new Map<string, AgentRun>();
  const liveTurns = new Map<string, LiveTurn>();
  events.subscribe((e) => {
    trackLiveTurns(liveTurns, e);
    const agent = "agent" in e ? e.agent : undefined;
    const change = stateAfter(e, agent ? runs.get(agent) : undefined);
    if (change) runs.set(change.agent, change.run);
  });
  const app = new Hono();
  mapErrors(app);
  app.use(
    "*",
    slowRequests({
      ...(deps.warn && { warn: deps.warn }),
      ...(deps.slowRequestMs !== undefined && {
        thresholdMs: deps.slowRequestMs,
      }),
    }),
  );
  app.use(
    "*",
    localAccess({
      ...deps,
      turnPaths: TURN_PATHS,
      ownAuthPrefixes: ["/hooks/"],
    }),
  );

  webRoutes(app, deps.webDir);

  agentRoutes(app, {
    store,
    countQueuedMessages: deps.messages.countQueuedMessages,
    agents: deps.agents,
    workflows: deps.workflows,
    listPendingApprovals: deps.approvals.listPending,
    listPendingQuestions: deps.tasks.listPendingQuestions,
    getAgentActivity: deps.getAgentActivity,
    listTurnSteps: deps.listTurnSteps,
    agentsDir,
    listReachableAgents: deps.listReachableAgents,
    getAgentRules: deps.getAgentRules,
    ...(deps.models && { findModelKind: deps.models.findModelKind }),
    ...(deps.worktreesDir !== undefined && {
      worktreesDir: deps.worktreesDir,
    }),
    run: (agent) => runs.get(agent),
    live: (agent) => [...liveTurns.values()].filter((t) => t.agent === agent),
  });

  getModelCatalogRoute(app, deps.models ?? {});

  app.get("/api/log", (c) => {
    const thread = c.req.query("thread");
    const rawLimit = c.req.query("limit");
    const limit = rawLimit === undefined ? undefined : Number(rawLimit);
    if (limit !== undefined && (!Number.isInteger(limit) || limit <= 0)) {
      return c.json({ error: "limit must be a positive integer" }, 400);
    }
    return c.json(
      store.log({
        ...(thread !== undefined && { thread }),
        ...(limit !== undefined && { limit }),
      }),
    );
  });

  postMessageRoute(app, deps.messages.postHumanMessage);

  app.get("/api/events", (c) => liveEvents(c, events));

  cancelThreadRoute(app, {
    readThreadMessages: deps.messages.readThreadMessages,
    cancelThread: deps.tasks.cancelThread,
  });
  threadRoutes(app, deps.messages, deps.workflowViews.listThreadWorkflows);
  metricsRoutes(app, { store, agents: deps.agents });
  gateRoutes(app, deps.gateQueries);
  subscriptionRoutes(app, {
    authenticateExternalCaller: deps.authenticateExternalCaller,
    subscriptions: deps.subscriptions,
    tasks: deps.tasks,
    ...(deps.taskPollMs !== undefined && { pollMs: deps.taskPollMs }),
  });
  // Each feature's routes, with the task service's deps (ADR 0128); the
  // tasks feature's come first (ADR 0138).
  for (const { mount } of adapterRegistry.routes) {
    mount(
      app,
      {
        store,
        features: deps.features,
        tasks: deps.tasks,
        approvals: deps.approvals,
        workflowViews: deps.workflowViews,
        subscriptions: deps.subscriptions,
        authenticateExternalCaller: deps.authenticateExternalCaller,
        gate,
        ...entities,
        workspace,
        clock: deps.clock,
        ids: deps.ids,
        events,
        ...(deps.cancels && { cancels: deps.cancels }),
        ...(deps.taskPollMs !== undefined && { pollMs: deps.taskPollMs }),
      },
      {
        agentsDir,
        ...withMemory,
        ...(deps.pluginsFile !== undefined && {
          pluginsFile: deps.pluginsFile,
        }),
      },
    );
  }
  dbRoutes(app, { store });
  postWebhookMessageRoute(app, {
    postWebhookMessage: deps.messages.postWebhookMessage,
    ids: deps.ids,
    webhooks: deps.webhooks ?? new Map(),
  });

  const { decideToolUse } = deps;
  decideToolUseRoute(app, { turns, decideToolUse });
  decideAntigravityToolUseRoute(app, {
    turns,
    decideToolUse,
    audit: (entry) => store.audit(entry),
  });

  app.all("/mcp", async (c) => {
    const turn = turns.get(bearer(c));
    if (!turn) return c.json({ error: "missing or bad turn token" }, 401);
    // agy opens an event stream with GET. Ours is stateless and closes it, and
    // agy then drops the server after a few retries; 405 says there is none.
    if (c.req.method === "GET" && turn.agent.load().route === "antigravity") {
      return c.body(null, 405, { Allow: "POST" });
    }
    return handleAgentbus(c.req.raw, turn, {
      store,
      features: deps.features,
      tasks: deps.tasks,
      gate,
      approvals: deps.approvals,
      events,
      ...entities,
      ids: deps.ids,
      clock: deps.clock,
      ...(deps.cancels && { cancels: deps.cancels }),
      ...(deps.pluginsFile !== undefined && {
        pluginsFile: deps.pluginsFile,
      }),
    });
  });

  app.all("/mcp/external", async (c) => {
    const external = externalCaller(c, deps.authenticateExternalCaller);
    if (!external) return c.json({ error: "missing or bad token" }, 401);
    // The Claude session behind the call, so notices reach only it (ADR 0118).
    const session = c.req.header("x-agentbus-session") ?? "";
    if (session && !isSessionId(session)) {
      return c.json({ error: "bad x-agentbus-session" }, 400);
    }
    return handleExternal(
      c.req.raw,
      `external:${external.name}`,
      {
        store,
        features: deps.features,
        tasks: deps.tasks,
        approvals: deps.approvals,
        workflowViews: deps.workflowViews,
        subscriptions: deps.subscriptions,
        authenticateExternalCaller: deps.authenticateExternalCaller,
        gate,
        ...entities,
        workspace,
        clock: deps.clock,
        ids: deps.ids,
        events,
        ...(deps.cancels && { cancels: deps.cancels }),
        ...(deps.pluginsFile !== undefined && {
          pluginsFile: deps.pluginsFile,
        }),
        ...(deps.worktreesDir !== undefined && {
          worktreesDir: deps.worktreesDir,
        }),
        ...withMemory,
      },
      session,
    );
  });

  return app;
}
