import type { EvalRun } from "../../domain/model/eval-run.ts";
import type { ListEvalRunsPort } from "../../ports/in/list-eval-runs.port.ts";
import type { EvalRunRepository } from "../../ports/out/eval-run.repository.ts";
import type { ListEvalRunsQuery } from "./list-eval-runs.query.ts";

export class ListEvalRunsUseCase implements ListEvalRunsPort {
  constructor(private readonly evalRuns: Pick<EvalRunRepository, "list">) {}

  execute({ target }: ListEvalRunsQuery): EvalRun[] {
    return this.evalRuns.list(target);
  }
}
