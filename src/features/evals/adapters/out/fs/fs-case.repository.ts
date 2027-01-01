// The cases there are, read on each call so an edited one applies at once.
import type { LoadedPlugin } from "../../../../../core/plugin/domain/model/plugin-manifest.ts";
import type { PluginRoot } from "../../../../../core/plugin/domain/model/plugin-root.ts";
import type { EvalCase } from "../../../domain/model/case.ts";
import type { CaseRepository } from "../../../ports/out/case.repository.ts";
import { loadAllCases } from "./all-cases.ts";

export class FsCaseRepository implements CaseRepository {
  constructor(private readonly projectRoot: PluginRoot) {}

  all(plugins: LoadedPlugin[]): EvalCase[] {
    return loadAllCases(this.projectRoot, plugins).cases;
  }
}
