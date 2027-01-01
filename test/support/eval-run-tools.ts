// A turn's context whose runs are the use cases a test gives.
import type { ChainContext } from "../../src/core/engine/tool-call/interceptor.ts";
import type { EvalRunsUseCases } from "../../src/features/evals/eval-runs.module.ts";

export const runsContext = (
  runs: Partial<EvalRunsUseCases>,
  ctx: Record<string, unknown>,
) => ({ ...ctx, features: { evals: { runs } } }) as unknown as ChainContext;
