// The evals service over the real stack (ADR 0162 §6): the task service and the
// gate of a server, git, trial folders under `<data>/evals/workspaces` and the
// case files of core and of every plugin. The CLI, the HTTP routes and the
// agentbus tools each build it from their `FeatureDeps`.
import { hostname } from "node:os";
import { join } from "node:path";
import { defaultWorktreesDir } from "../../../../../adapters/out/claude/instances.ts";
import { FindAgentQuery } from "../../../../../core/agent/queries/find-agent/find-agent.query.ts";
import type { LoadedPlugin } from "../../../../../core/plugin/domain/model/plugin-manifest.ts";
import type { PluginRoot } from "../../../../../core/plugin/domain/model/plugin-root.ts";
import { ListPluginsQuery } from "../../../../../core/plugin/queries/list-plugins/list-plugins.query.ts";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { profileOf } from "../../../app/field.ts";
import { buildItem, isLabeller } from "../../../app/item.ts";
import { JUDGE_TARGET } from "../../../app/judge.ts";
import { createEvalsService, type EvalsService } from "../../../app/service.ts";
import type { Profile } from "../../../domain/model/profile.ts";
import type { EvalJudge } from "../../../ports/runner.ts";
import { itemSource } from "../../in/mcp/item-tool.ts";
import { type CaseLoad, type CaseSource, loadCases } from "../fs/cases.ts";
import { loadHoldout } from "../fs/holdout.ts";
import { loadProfiles } from "../fs/profiles.ts";
import { loadRubrics } from "../fs/rubrics.ts";
import { casesAtOf } from "../git/cases-at.ts";
import { GitEvalGit } from "../git/eval-git.ts";
import { GitWorkspaces } from "../git/workspaces.ts";
import { evalCommands, evalTasks } from "./runner-ports.ts";

/**
 * Where case files are read from: core's folders, then each loaded plugin's with
 * its id, so a plugin agent's cases belong to `<plugin>.<name>` (ADR 0154, 0162 §9).
 */
export function caseSources(
  projectRoot: PluginRoot,
  plugins: LoadedPlugin[],
): CaseSource[] {
  return [
    { definitionsDir: projectRoot.definitionsDir },
    ...plugins.map((p) => ({
      definitionsDir: p.root.definitionsDir,
      plugin: p.manifest.id,
    })),
  ];
}

/**
 * Every case the runner may run: the repo's and plugins' suites, then the held-out
 * cases of `<serverRoot>/data/evals-holdout/`, which sit outside every checkout
 * (ADR 0167).
 */
export function loadAllCases(
  projectRoot: PluginRoot,
  plugins: LoadedPlugin[],
): CaseLoad {
  const repo = loadCases(caseSources(projectRoot, plugins));
  const held = loadHoldout(join(projectRoot.serverRoot, "data"));
  return {
    cases: [...repo.cases, ...held.cases],
    errors: [...repo.errors, ...held.errors],
  };
}

/** Judge tasks at once when neither the deps nor a server say; the default of `serve --parallel`. */
const DEFAULT_JUDGE_PARALLEL = 4;

let serverParallel: number | undefined;

/** Records how many turns the server runs at once, so the judge sample uses no more (ADR 0168 §7); undefined clears it. */
export function setServerParallel(n: number | undefined): void {
  serverParallel = n;
}

const usable = (n: number | undefined): n is number =>
  n !== undefined && Number.isInteger(n) && n >= 1;

/** The judge tasks to run at once: the deps' limit, else the server's, else 4. */
export function judgeParallel(deps: { parallel?: number }): number {
  if (usable(deps.parallel)) return deps.parallel;
  return usable(serverParallel) ? serverParallel : DEFAULT_JUDGE_PARALLEL;
}

export function evalsService(deps: FeatureDeps): EvalsService {
  const { projectRoot, agents, listPlugins } = deps;
  const { serverRoot, definitionsDir } = projectRoot;
  return createEvalsService({
    store: deps.store.evals,
    clock: deps.clock,
    ids: deps.ids,
    git: new GitEvalGit(),
    workspaces: new GitWorkspaces(
      join(serverRoot, "data", "evals", "workspaces"),
      join(definitionsDir, "evals", "fixtures"),
    ),
    tasks: evalTasks(
      deps,
      deps.worktreesDir ?? defaultWorktreesDir(deps.agentsDir),
    ),
    commands: evalCommands(deps.gate),
    proc: { pid: process.pid, host: hostname() },
    // Read on each run, so an edited case applies at once.
    cases: () =>
      loadAllCases(
        projectRoot,
        listPlugins.execute(new ListPluginsQuery()).plugins,
      ).cases,
    // The cases of a git ref of this repository, for `run_eval(..., ref)` (ADR 0168 §2).
    casesAt: casesAtOf(definitionsDir),
    judge: evalJudge(deps),
    profile: profileLookup(deps),
    labeller: (agent) =>
      isLabeller(agent, agents.find.execute(new FindAgentQuery(agent))),
    parallel: judgeParallel(deps),
  });
}

/** The eval profile of an agent, from `evals/profiles/`; the profile files are read once per service. */
function profileLookup({
  agents,
  agentsDir,
}: Pick<FeatureDeps, "agents" | "agentsDir">) {
  let loaded: Profile[] | undefined;
  return (agent: string): Profile | null => {
    const spec = agents.find.execute(new FindAgentQuery(agent));
    if (!spec) return null;
    loaded ??= loadProfiles(agentsDir).profiles;
    const name = profileOf(spec);
    return loaded.find((p) => p.name === name) ?? null;
  };
}

/** The rubrics of `evals/rubrics/` and the model `eval-judge` is set to, both read on each call so an edit applies at once. */
function evalJudge(
  deps: Pick<FeatureDeps, "agents" | "projectRoot" | "store">,
): EvalJudge {
  const { agents, store } = deps;
  const dir = deps.projectRoot.definitionsDir;
  return {
    rubric: (name) => loadRubrics(dir).rubrics.get(name) ?? null,
    model: () =>
      agents.find.execute(new FindAgentQuery(JUDGE_TARGET))?.model ?? "unknown",
    item: (taskId, rubric) =>
      buildItem(itemSource(store, deps), `${taskId}:${rubric}`),
  };
}
