import type { LoadedPlugin } from "../../../../core/plugin/domain/model/plugin-manifest.ts";
import type { EvalCase } from "../../domain/model/case.ts";

export interface CaseRepository {
  /**
   * Every case the runner may run, read fresh on each call: the repo's and the
   * plugins' suites, then the held-out cases, which sit outside every checkout
   * (ADR 0167).
   */
  all(plugins: LoadedPlugin[]): EvalCase[];
}
