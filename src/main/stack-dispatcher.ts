// The stack's turns: the runner of each kind and the dispatcher that feeds them.

import {
  instantiatedAgents,
  taskLimitsOf,
} from "../core/agent/domain/model/agent-concurrency.ts";
import type { RunnerName } from "../core/agent/domain/model/agent-spec.ts";
import { ListAgentSpecsQuery } from "../core/agent/queries/list-agent-specs/list-agent-specs.query.ts";
import type { AgentRunner } from "../core/engine/agent.runner.ts";
import type { DispatcherProcess } from "../core/engine/dispatcher.process.ts";
import {
  codeRunnerModule,
  dispatcherProcess,
  engineModule,
  nativeRunnerModule,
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
  const { store } = opts;
  const { clock, ids, events, entities, capabilities, port, turns, cancels } =
    core;
  const { models, gate, tasks, toolUse, toolCalls, worktreesDir } = services;
  const { turnBlocks } = services;
  const runnerTasks = {
    ...tasks,
    ...engineModule({ ...tasks, store, events }),
  };
  const { native } = nativeRunnerModule({
    store,
    tasks: runnerTasks,
    ...toolCalls,
    capabilities,
    // Adapters are built on first use and reused, so chains share health.
    models,
    clock,
    events,
    turnBlocks,
  });
  const claudeSettings = { port, ...opts.claude, worktreesDir, turnBlocks };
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
        antigravity: { port, ...opts.antigravity, worktreesDir, turnBlocks },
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
    agents: (id) => entities.agentRepository.folders().find((a) => a.id === id),
    instantiated: () => instantiatedAgents(specs()),
    taskLimits: () => taskLimitsOf(specs()),
    runners,
    gate,
    clock,
    events,
    cancels,
    ...(opts.onTurn && { onTurn: opts.onTurn }),
  });
}
