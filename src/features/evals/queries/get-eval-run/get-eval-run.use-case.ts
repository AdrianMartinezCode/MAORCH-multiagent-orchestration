// One run as a grid, each judge grade flagged with whether its judge is
// calibrated (ADR 0162 §5).
import {
  calibrationBasisLookup,
  calibrationLookup,
  calibrationRows,
} from "../../domain/model/calibration.ts";
import {
  type HoldoutRunView,
  holdoutTotals,
  type RunView,
  runView,
} from "../../domain/model/run-view.ts";
import type { GetEvalRunPort } from "../../ports/in/get-eval-run.port.ts";
import type { EvalRunRepository } from "../../ports/out/eval-run.repository.ts";
import type { JudgedItemReader } from "../../ports/out/judged-item.reader.ts";
import type { LabelRepository } from "../../ports/out/label.repository.ts";
import type { GetEvalRunQuery } from "./get-eval-run.query.ts";

export class GetEvalRunUseCase implements GetEvalRunPort {
  constructor(
    private readonly evalRuns: Pick<EvalRunRepository, "get" | "results">,
    private readonly labels: Pick<LabelRepository, "list">,
    private readonly judgedItems: Pick<JudgedItemReader, "items">,
  ) {}

  execute({
    runId,
    outside,
  }: GetEvalRunQuery): RunView | HoldoutRunView | null {
    const run = this.evalRuns.get(runId);
    if (!run) return null;
    const rows = calibrationRows(
      this.labels.list(),
      this.judgedItems.items({}),
    );
    const view = runView(
      run,
      this.evalRuns.results(runId),
      calibrationLookup(rows),
      calibrationBasisLookup(rows),
    );
    // A held-out run's cases stay unseen outside the page and the command (ADR 0167).
    return outside && run.suite === "holdout" ? holdoutTotals(view) : view;
  }
}
