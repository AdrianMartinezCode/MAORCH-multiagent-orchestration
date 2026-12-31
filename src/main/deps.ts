// The gate and reachability over one rules folder and one agents folder.

import { join } from "node:path";
import { FsAgentRepository } from "../adapters/out/definitions/fs-agent.repository.ts";
import { FsPluginRepository } from "../adapters/out/definitions/fs-plugin.repository.ts";
import { FsTeamRepository } from "../adapters/out/definitions/fs-team.repository.ts";
import { FsWorkflowRepository } from "../adapters/out/definitions/fs-workflow.repository.ts";
import {
  loadRuleAssignments,
  readCatalogue,
} from "../adapters/out/definitions/rule-assignments.ts";
import { specLoader } from "../adapters/out/definitions/spec-cache.ts";
import { PrologEngine } from "../adapters/out/swipl/engine.ts";
import { PrologExplainer } from "../adapters/out/swipl/explain.ts";
import { createPrologGate, type Granted } from "../adapters/out/swipl/gate.ts";
import type { GateExplainer } from "../adapters/out/swipl/gate-explain.ts";
import {
  createHandsTasks,
  createReaches,
  type Reaches,
} from "../adapters/out/swipl/reach.ts";
import { PrologRules } from "../adapters/out/swipl/rules.ts";
import { teamsDirFor } from "../core/agent/domain/model/team.ts";
import type { EntityDeps } from "../core/app/act.ts";
import type { Catalogue } from "../core/gate/domain/model/rule-assignments.ts";
import type { Mode } from "../core/gate/domain/model/trace-settings.ts";
import type { ActionPolicy } from "../core/gate/ports/out/action.policy.ts";
import {
  corePluginRoot,
  type PluginRoots,
  rootsNow,
} from "../core/plugin/domain/model/plugin-root.ts";
import { type AgentModule, agentModule } from "./agent.module.ts";
import { pluginModule } from "./plugin.module.ts";

/**
 * The queries, workflows and folders of the project of `agentsDir` and of every
 * plugin root (ADR 0206). `memoryDir` is where listed agents find their notes.
 */
export function entityDeps(
  agentsDir: string,
  pluginRoots: PluginRoots,
  memoryDir?: string,
): EntityDeps & { agents: AgentModule } {
  return {
    agents: agentModule({
      agents: new FsAgentRepository(agentsDir, pluginRoots, memoryDir),
      teams: new FsTeamRepository(agentsDir, pluginRoots),
    }),
    ...pluginModule({ plugins: new FsPluginRepository(pluginRoots) }),
    workflows: new FsWorkflowRepository(agentsDir, pluginRoots),
    projectRoot: corePluginRoot(agentsDir),
    agentsDir,
  };
}

export type PrologDeps = {
  gate: ActionPolicy;
  reaches: Reaches;
  handsTasks: Reaches;
  /** Explain, matrix and the rules browser over the same rules (ADR 0153). */
  explainer: GateExplainer;
};

/** The rule catalogue of `rulesDir`; a folder with none offers no rule, so any `rules:` entry is an error. */
function catalogueIn(rulesDir: string): Catalogue {
  try {
    return readCatalogue(rulesDir);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw err;
  }
}

/** An engine over the rules next to `agentsDir`, for the `gate` command; read-only. */
export async function startExplainer(
  agentsDir: string,
  rulesDir = join(corePluginRoot(agentsDir).serverRoot, "rules"),
  plugins: PluginRoots = [],
): Promise<GateExplainer> {
  const { explainer } = prologDeps({
    engine: await PrologEngine.start(),
    rulesDir,
    agentsDir,
    plugins,
  });
  return explainer;
}

/**
 * Agent specs are read from `agentsDir` again whenever a file they come from
 * has changed since the last call (ADR 0176); team rules from
 * `teamsDir`, which sits next to `agentsDir` unless given.
 */
export function prologDeps(opts: {
  engine: PrologEngine;
  rulesDir: string;
  agentsDir: string;
  teamsDir?: string;
  /** Plugin roots whose agents the gate knows besides core's (ADR 0154); their rules come later. */
  plugins?: PluginRoots;
  granted?: Granted;
  /** How an agent's decisions are traced; every decision then carries its detail (ADR 0153). */
  traceMode?: (agent: string) => Mode;
}): PrologDeps {
  const teamsDir = opts.teamsDir ?? teamsDirFor(opts.agentsDir);
  const rules = new PrologRules(
    opts.engine,
    opts.rulesDir,
    opts.agentsDir,
    teamsDir,
    // The `rules:` of every plugin, team and agent, as uses/1,2 files (ADR 0154).
    // A plugin whose `rules:` do not load has its agents denied as rules_error.
    () =>
      loadRuleAssignments(
        opts.agentsDir,
        rootsNow(opts.plugins ?? []),
        catalogueIn(opts.rulesDir),
        teamsDir,
      ),
  );
  // Read again only after a file the specs come from changes (ADR 0176).
  const agents = specLoader(opts.agentsDir, opts.plugins ?? []);
  return {
    gate: createPrologGate({
      rules,
      agents,
      ...(opts.granted && { granted: opts.granted }),
      ...(opts.traceMode && { traceMode: opts.traceMode }),
    }),
    reaches: createReaches({ rules, agents }),
    handsTasks: createHandsTasks({ rules, agents }),
    explainer: new PrologExplainer(rules, agents),
  };
}
