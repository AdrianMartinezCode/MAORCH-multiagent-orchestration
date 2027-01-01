import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { EvalRun } from "../../domain/model/eval-run.ts";
import type { ListEvalRunsQuery } from "../../queries/list-eval-runs/list-eval-runs.query.ts";

/** Newest first. */
export interface ListEvalRunsPort
  extends UseCase<ListEvalRunsQuery, EvalRun[]> {}
