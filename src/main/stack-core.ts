// What the stack starts first: the event bus, the use cases the later parts are
// built on, the port and the token, and what is done once before anyone is served.

import { join } from "node:path";
import { freePort } from "../adapters/in/http/start.ts";
import { McpCapabilityGateway } from "../adapters/out/capabilities/session.ts";
import {
  addAgentSources,
  addPluginSources,
  loadSources,
} from "../adapters/out/definitions/sources.ts";
import { GitTaskBranchReader } from "../adapters/out/git/git-task-branch.reader.ts";
import { EventBus } from "../adapters/out/memory/event-bus.ts";
import { systemIds } from "../adapters/out/system/ids.ts";
import { systemClock } from "../adapters/out/system/system-clock.ts";
import { FindAgentQuery } from "../core/agent/queries/find-agent/find-agent.query.ts";
import { OpenTurnRegistry } from "../core/engine/open-turn.registry.ts";
import { RunningTurnRegistry } from "../core/engine/running-turn.registry.ts";
import { DismissAllStaleWaitsCommand } from "../core/message/commands/dismiss-all-stale-waits/dismiss-all-stale-waits.command.ts";
import { corePluginRoot } from "../core/plugin/domain/model/plugin-root.ts";
import { RecordTaskToolCallCommand } from "../core/task/commands/record-task-tool-call/record-task-tool-call.command.ts";
import { entityDeps } from "./deps.ts";
import { externalCallerModule } from "./external-caller.module.ts";
import { wireFeatures } from "./features.ts";
import { messageModule } from "./message.module.ts";
import { pluginRootModule, registryRoots } from "./plugin-root.module.ts";
import { readsModule } from "./reads.module.ts";
import type { StackOptions } from "./stack.ts";
import { taskLifecycleModule } from "./task-lifecycle.module.ts";

export type StackCore = Awaited<ReturnType<typeof stackCore>>;

export async function stackCore(opts: StackOptions) {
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
  const { definitionsDir } = entities.projectRoot;
  // config/events.json, then each agent's own events.json (ADR 0085), then
  // those of the plugins whose code is trusted and current (ADR 0154).
  const sources = addPluginSources(
    addAgentSources(
      loadSources(
        opts.eventsConfig ?? join(definitionsDir, "config", "events.json"),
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
  return {
    clock,
    ids,
    warn,
    events,
    reads,
    message,
    externalCallers,
    lifecycle,
    listLoadableRoots,
    pluginRoots,
    entities,
    capabilities,
    port,
    turns,
    cancels,
    token,
    sources,
  };
}
