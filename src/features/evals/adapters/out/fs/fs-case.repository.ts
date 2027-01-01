// The case files of core, of every plugin and of the held-out folder.
import { join } from "node:path";
import type { LoadedPlugin } from "../../../../../core/plugin/domain/model/plugin-manifest.ts";
import type { PluginRoot } from "../../../../../core/plugin/domain/model/plugin-root.ts";
import type { EvalCase } from "../../../domain/model/case.ts";
import type { CaseRepository } from "../../../ports/out/case.repository.ts";
import { type CaseLoad, type CaseSource, loadCases } from "./cases.ts";
import { loadHoldout } from "./holdout.ts";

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

export class FsCaseRepository implements CaseRepository {
  constructor(private readonly projectRoot: PluginRoot) {}

  all(plugins: LoadedPlugin[]): EvalCase[] {
    return loadAllCases(this.projectRoot, plugins).cases;
  }
}
