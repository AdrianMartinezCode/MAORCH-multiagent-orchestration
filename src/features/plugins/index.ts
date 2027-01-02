// Project plugins (ADR 0154, epics E2 and E3): the registry `data/plugins.json`
// and its use cases (register, unregister, enable, disable, trust, untrust,
// list, validate, plus format, scaffold and the landing of ADR 0160). Reached
// from `pnpm cli plugins ...` (the only way to trust a plugin), `GET
// /api/plugins` (read-only) and six agentbus tools for outside sessions:
// plugin_format, scaffold_plugin, validate_plugin, register_plugin,
// unregister_plugin, list_plugins. There is no tool or route for trust. An agent
// with `manages_plugins: true` has five of them, with `register_plugin` asking
// (ADR 0160).
import type { AgentSpec } from "../../core/agent/domain/model/agent-spec.ts";
import type { AnnounceEndedThreadsPort } from "../../core/message/ports/in/announce-ended-threads.port.ts";
import type { Clock } from "../../core/shared/clock.ts";
import type { EventPublisher } from "../../core/shared/event.publisher.ts";
import type { UnitOfWork } from "../../core/shared/unit-of-work.ts";
import { actingWorkspace } from "../../core/task/domain/model/task-workspace.ts";
import type { ApplyTaskChangesPort } from "../../core/task/ports/in/apply-task-changes.port.ts";
import type { ListTaskEventsOfTypePort } from "../../core/task/ports/in/list-task-events-of-type.port.ts";
import type { ListTasksPort } from "../../core/task/ports/in/list-tasks.port.ts";
import type { RecordTaskEventPort } from "../../core/task/ports/in/record-task-event.port.ts";
import { defineFeature } from "../adapter-types.ts";
import type { TurnContext } from "../types.ts";
import { PLUGINS_CLI } from "./adapters/in/cli/plugins.commands.ts";
import { pluginsRoutes } from "./adapters/in/http/list-registered-plugins.route.ts";
import { PLUGINS_EXTERNAL } from "./adapters/in/mcp/plugin.tools.ts";
import { PLUGINS_TOOLS } from "./adapters/in/turn/plugin.tools.ts";
import { DisablePluginUseCase } from "./commands/disable-plugin/disable-plugin.use-case.ts";
import { EnablePluginUseCase } from "./commands/enable-plugin/enable-plugin.use-case.ts";
import { LandPluginUseCase } from "./commands/land-plugin/land-plugin.use-case.ts";
import { RegisterPluginUseCase } from "./commands/register-plugin/register-plugin.use-case.ts";
import { TrustPluginUseCase } from "./commands/trust-plugin/trust-plugin.use-case.ts";
import { UnregisterPluginUseCase } from "./commands/unregister-plugin/unregister-plugin.use-case.ts";
import { UntrustPluginUseCase } from "./commands/untrust-plugin/untrust-plugin.use-case.ts";
import {
  MANAGES_PLUGINS,
  pluginsFacts,
} from "./domain/model/manages-plugins.ts";
import { pluginAgentsSection } from "./domain/model/plugin-agents-section.ts";
import type { DisablePluginPort } from "./ports/in/disable-plugin.port.ts";
import type { EnablePluginPort } from "./ports/in/enable-plugin.port.ts";
import type { FindLandingPort } from "./ports/in/find-landing.port.ts";
import type { GetPluginFormatPort } from "./ports/in/get-plugin-format.port.ts";
import type { LandPluginPort } from "./ports/in/land-plugin.port.ts";
import type { ListLandedCheckoutsPort } from "./ports/in/list-landed-checkouts.port.ts";
import type { ListLoadableRootsPort } from "./ports/in/list-loadable-roots.port.ts";
import type { ListRegisteredPluginsPort } from "./ports/in/list-registered-plugins.port.ts";
import type { RegisterPluginPort } from "./ports/in/register-plugin.port.ts";
import type { ScaffoldPluginPort } from "./ports/in/scaffold-plugin.port.ts";
import type { TrustPluginPort } from "./ports/in/trust-plugin.port.ts";
import type { UnregisterPluginPort } from "./ports/in/unregister-plugin.port.ts";
import type { UntrustPluginPort } from "./ports/in/untrust-plugin.port.ts";
import type { ValidatePluginPort } from "./ports/in/validate-plugin.port.ts";
import type { CoreAgentReader } from "./ports/out/core-agent.reader.ts";
import type { PluginEntryRepository } from "./ports/out/plugin-entry.repository.ts";
import type { PluginLandingGateway } from "./ports/out/plugin-landing.gateway.ts";
import type { PluginSourceReader } from "./ports/out/plugin-source.reader.ts";
import type { PluginWorkflowReader } from "./ports/out/plugin-workflow.reader.ts";
import { FindLandingUseCase } from "./queries/find-landing/find-landing.use-case.ts";
import { GetPluginFormatUseCase } from "./queries/get-plugin-format/get-plugin-format.use-case.ts";
import { ListLandedCheckoutsUseCase } from "./queries/list-landed-checkouts/list-landed-checkouts.use-case.ts";
import { ListRegisteredPluginsUseCase } from "./queries/list-registered-plugins/list-registered-plugins.use-case.ts";
import { ScaffoldPluginUseCase } from "./queries/scaffold-plugin/scaffold-plugin.use-case.ts";
import { ValidatePluginUseCase } from "./queries/validate-plugin/validate-plugin.use-case.ts";

/** What needs a registry file. */
export type PluginRegistryUseCases = {
  registerPlugin: RegisterPluginPort;
  unregisterPlugin: UnregisterPluginPort;
  enablePlugin: EnablePluginPort;
  disablePlugin: DisablePluginPort;
  trustPlugin: TrustPluginPort;
  untrustPlugin: UntrustPluginPort;
  listRegisteredPlugins: ListRegisteredPluginsPort;
  validatePlugin: ValidatePluginPort;
  listLoadableRoots: ListLoadableRootsPort;
};

export type PluginUseCases = {
  getPluginFormat: GetPluginFormatPort;
  scaffoldPlugin: ScaffoldPluginPort;
  // Landing is git alone, so a server without a registry file lands too.
  findLanding: FindLandingPort;
  landPlugin: LandPluginPort;
  listLandedCheckouts: ListLandedCheckoutsPort;
  /** Null on a server without a registry file. */
  registry: PluginRegistryUseCases | null;
};

declare module "../types.ts" {
  interface FeatureUseCases {
    plugins: PluginUseCases;
  }
}

export type PluginModuleDeps = {
  /** The registry file's entries and the roots `main` reads from it. */
  registry: {
    entries: PluginEntryRepository;
    listLoadableRoots: ListLoadableRootsPort;
  } | null;
  source: PluginSourceReader;
  landing: PluginLandingGateway;
  coreAgents: CoreAgentReader;
  /** The frontmatter keys a plugin agent may not set, for `plugin_format`. */
  coreOnlyKeys: readonly string[];
  /** This server's root: where `data/`, `rules/` and `config/` are (ADR 0154). */
  serverRoot: string;
  clock: Clock;
  /** Where the server's event bus is; the CLI has none. */
  events?: EventPublisher | undefined;
  unitOfWork: UnitOfWork;
  listTasks: ListTasksPort;
  applyTaskChanges: ApplyTaskChangesPort;
  announceEndedThreads: AnnounceEndedThreadsPort;
  recordTaskEvent: RecordTaskEventPort;
  listTaskEventsOfType: ListTaskEventsOfTypePort;
  /** What the listing and the validation say of a plugin's `workflows/`. */
  workflows?: PluginWorkflowReader | undefined;
};

/** The use cases of the feature, built once per process. */
export function pluginModule(deps: PluginModuleDeps): PluginUseCases {
  const { source, landing, serverRoot, recordTaskEvent } = deps;
  return {
    getPluginFormat: new GetPluginFormatUseCase(source, deps.coreOnlyKeys),
    scaffoldPlugin: new ScaffoldPluginUseCase(source),
    findLanding: new FindLandingUseCase(landing),
    landPlugin: new LandPluginUseCase(landing, recordTaskEvent),
    listLandedCheckouts: new ListLandedCheckoutsUseCase(
      deps.listTaskEventsOfType,
    ),
    registry: deps.registry && registryUseCases(deps, deps.registry),
  };

  function registryUseCases(
    d: PluginModuleDeps,
    { entries, listLoadableRoots }: NonNullable<PluginModuleDeps["registry"]>,
  ): PluginRegistryUseCases {
    return {
      registerPlugin: new RegisterPluginUseCase(
        entries,
        source,
        d.clock,
        recordTaskEvent,
      ),
      unregisterPlugin: new UnregisterPluginUseCase(
        entries,
        d.listTasks,
        d.applyTaskChanges,
        d.announceEndedThreads,
        d.unitOfWork,
        d.events,
      ),
      enablePlugin: new EnablePluginUseCase(entries),
      disablePlugin: new DisablePluginUseCase(entries),
      trustPlugin: new TrustPluginUseCase(entries, source),
      untrustPlugin: new UntrustPluginUseCase(entries),
      listRegisteredPlugins: new ListRegisteredPluginsUseCase(
        entries,
        source,
        serverRoot,
        d.workflows,
      ),
      validatePlugin: new ValidatePluginUseCase(
        entries,
        source,
        d.coreAgents,
        serverRoot,
        d.workflows,
      ),
      listLoadableRoots,
    };
  }
}

/** The section naming the agents of the plugin whose repo this turn works in. */
function pluginAgentsContext(spec: AgentSpec, turn: TurnContext): string {
  if (spec.plugin || !turn.tasks || turn.thread === null) return "";
  const task = turn.tasks.ofThread(turn.thread);
  const workspace = actingWorkspace(task, spec);
  const agents = workspace ? turn.pluginAgentsOf(workspace) : null;
  return pluginAgentsSection(spec, agents ?? []);
}

export const plugins = defineFeature({
  id: "plugins",
  // A core agent sees the agents of the plugin its task's repo holds (ADR 0164).
  context: pluginAgentsContext,
  tools: PLUGINS_TOOLS,
  frontmatter: [MANAGES_PLUGINS],
  facts: pluginsFacts,
  factNames: ["manages_plugins"],
  cli: PLUGINS_CLI,
  routes: pluginsRoutes,
  external: PLUGINS_EXTERNAL,
});
