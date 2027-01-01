// The stack's turns: the runner of each kind and the dispatcher that feeds them.

import { loadAllAgents } from "../adapters/out/definitions/agents.ts";
import type { RunnerName } from "../core/agent/domain/model/agent-spec.ts";
import { ListAgentSpecsQuery } from "../core/agent/queries/list-agent-specs/list-agent-specs.query.ts";
import type { DispatcherProcess } from "../core/engine/dispatcher.process.ts";
import type { AgentRunner } from "../core/turn/ports/out/agent.runner.ts";
import {
  codeRunnerModule,
  dispatcherProcess,
  engineModule,
  nativeRunnerModule,
  toolCallModule,
} from "./engine.module.ts";
import { headlessRunnersModule } from "./headless-runners.module.ts";
import type { StackOptions } from "./stack.ts";
import type { StackCore } from "./stack-core.ts";
import type { StackServices } from "./stack-services.ts";

export function stackDispatcher(
  core: StackCore,
  services: StackServices,
  opts: StackOptions,
): DispatcherProcess {
  const { store, agentsDir } = opts;
  const {
    clock,
    ids,
    events,
    entities,
    pluginRoots,
    capabilities,
    port,
    turns,
    cancels,
  } = core;
  const { models, gate, tasks, approvals, toolUse, worktreesDir, features } =
    services;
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
  return dispatcherProcess({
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
}
