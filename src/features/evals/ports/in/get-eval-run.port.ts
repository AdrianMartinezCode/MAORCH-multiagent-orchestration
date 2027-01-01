import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { HoldoutRunView, RunView } from "../../domain/model/run-view.ts";
import type { GetEvalRunQuery } from "../../queries/get-eval-run/get-eval-run.query.ts";

/** Null when there is no such run. */
export interface GetEvalRunPort
  extends UseCase<GetEvalRunQuery, RunView | HoldoutRunView | null> {}
