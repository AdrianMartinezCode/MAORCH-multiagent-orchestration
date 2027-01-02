// What the stack starts last, and runs beside the turns: each feature's start,
// the watchdog, the worktree sweep and the schedules.

import { startSweeps } from "../adapters/in/timer/sweep-worktrees.ts";
import type { DispatcherProcess } from "../core/engine/dispatcher.process.ts";
import { STALL_MINUTES_DEFAULT } from "../core/engine/watchdog.process.ts";
import { FireDueSchedulesCommand } from "../core/schedule/commands/fire-due-schedules/fire-due-schedules.command.ts";
import { adapterRegistry } from "../features/adapter-registry.ts";
import type { FeatureStop } from "../features/adapter-types.ts";
import { watchdogProcess } from "./engine.module.ts";
import { scheduleModule } from "./schedule.module.ts";
import type { StackOptions } from "./stack.ts";
import type { StackCore } from "./stack-core.ts";
import type { StackServices } from "./stack-services.ts";
import { worktreeSweepModule } from "./worktree.module.ts";

export function startBackground(
  core: StackCore,
  services: StackServices,
  dispatcher: DispatcherProcess,
  opts: StackOptions,
) {
  const { store } = opts;
  const {
    clock,
    ids,
    warn,
    events,
    message,
    externalCallers,
    entities,
    cancels,
    sources,
  } = core;
  const {
    tasks,
    approvals,
    subscriptions,
    worktreesDir,
    features,
    workflowViews,
    threadReads,
    kept,
  } = services;
  // What each feature does once at start, such as marking dead eval runs (E3).
  const featureStops: FeatureStop[] = [];
  for (const { run } of adapterRegistry.starts) {
    const stop = run({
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
    if (stop) featureStops.push(stop);
  }
  // A stop that fails keeps neither the others nor the close from finishing.
  const stopFeatures = async () => {
    const done = await Promise.allSettled(featureStops.map(async (s) => s()));
    for (const r of done) {
      if (r.status === "rejected") warn(`a feature did not stop: ${r.reason}`);
    }
  };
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
      taskPlaces: store.taskPlaces,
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
  const { fireDueSchedules } = scheduleModule({
    store,
    events,
    clock,
    ids,
    checkAgentExists: entities.agents.exists,
    sendMessage: message.sendMessage,
    warn,
  });
  return {
    fireSchedules: (now?: Date) =>
      fireDueSchedules.execute(
        new FireDueSchedulesCommand(sources.schedules, now),
      ),
    stopWatchdog,
    stopSweeps,
    stopFeatures,
  };
}
