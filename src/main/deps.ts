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
import {
  type Granted,
  PrologActionPolicy,
} from "../adapters/out/swipl/prolog-action.policy.ts";
import { PrologExplainedActionPolicy } from "../adapters/out/swipl/prolog-explained-action.policy.ts";
import { PrologReachReader } from "../adapters/out/swipl/prolog-reach.reader.ts";
import { PrologRuleReader } from "../adapters/out/swipl/prolog-rule.reader.ts";
import { PrologRules } from "../adapters/out/swipl/rules.ts";
import { teamsDirFor } from "../core/agent/domain/model/team.ts";
import type { AgentRepository } from "../core/agent/ports/out/agent.repository.ts";
import type { EntityDeps } from "../core/engine/entity-use-cases.ts";
import type { Catalogue } from "../core/gate/domain/model/rule-assignments.ts";
import type { Mode } from "../core/gate/domain/model/trace-settings.ts";
import type { ExplainActionPort } from "../core/gate/ports/in/explain-action.port.ts";
import type { ActionPolicy } from "../core/gate/ports/out/action.policy.ts";
import type { ExplainedActionPolicy } from "../core/gate/ports/out/explained-action.policy.ts";
import type { ReachReader } from "../core/gate/ports/out/reach.reader.ts";
import type { RuleReader } from "../core/gate/ports/out/rule.reader.ts";
import {
  corePluginRoot,
  type PluginRoots,
  rootsNow,
} from "../core/plugin/domain/model/plugin-root.ts";
import type { WorkflowRepository } from "../core/workflow/ports/out/workflow.repository.ts";
import { ReadWorkflowUseCase } from "../core/workflow/queries/read-workflow/read-workflow.use-case.ts";
import { type AgentModule, agentModule } from "./agent.module.ts";
import { explainActionModule } from "./gate.module.ts";
import { pluginModule } from "./plugin.module.ts";

/**
 * The queries, workflows and folders of the project of `agentsDir` and of every
 * plugin root (ADR 0206). `memoryDir` is where listed agents find their notes.
 */
export function entityDeps(
  agentsDir: string,
  pluginRoots: PluginRoots,
  memoryDir?: string,
): EntityDeps & {
  agents: AgentModule;
  agentRepository: AgentRepository;
  workflows: WorkflowRepository;
} {
  const workflows = new FsWorkflowRepository(agentsDir, pluginRoots);
  const agentRepository = new FsAgentRepository(
    agentsDir,
    pluginRoots,
    memoryDir,
  );
  return {
    agents: agentModule({
      agents: agentRepository,
      teams: new FsTeamRepository(agentsDir, pluginRoots),
    }),
    // For the dispatcher, which runs a turn over an agent's folder.
    agentRepository,
    ...pluginModule({ plugins: new FsPluginRepository(pluginRoots) }),
    workflows,
    // Here and not in `workflow.module.ts`: a turn's context needs no store.
    readWorkflow: new ReadWorkflowUseCase(workflows, agentsDir),
    projectRoot: corePluginRoot(agentsDir),
    agentsDir,
  };
}

export type PrologDeps = {
  gate: ActionPolicy;
  reachReader: ReachReader;
  /** Explain and matrix over the same rules (ADR 0153). */
  explainedPolicy: ExplainedActionPolicy;
  /** The rules browser over them. */
  ruleReader: RuleReader;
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
): Promise<ExplainActionPort> {
  const { explainedPolicy } = prologDeps({
    engine: await PrologEngine.start(),
    rulesDir,
    agentsDir,
    plugins,
  });
  return explainActionModule(explainedPolicy).explainAction;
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
    gate: new PrologActionPolicy({
      rules,
      agents,
      ...(opts.granted && { granted: opts.granted }),
      ...(opts.traceMode && { traceMode: opts.traceMode }),
    }),
    reachReader: new PrologReachReader({ rules, agents }),
    explainedPolicy: new PrologExplainedActionPolicy(rules, agents),
    ruleReader: new PrologRuleReader(rules, agents),
  };
}
