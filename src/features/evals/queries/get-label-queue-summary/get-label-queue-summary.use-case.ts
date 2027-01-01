// What the evals team reads of the label queue (ADR 0168 §6). A held-out
// trial's task, or one under it, is not shown (ADR 0167).
import type { FindTaskChainPort } from "../../../../core/task/ports/in/find-task-chain.port.ts";
import { FindTaskChainQuery } from "../../../../core/task/queries/find-task-chain/find-task-chain.query.ts";
import { heldOut } from "../../domain/model/held-out.ts";
import {
  type LabelQueueView,
  queueItems,
  queueSummary,
  unlabelledItems,
} from "../../domain/model/label-queue.ts";
import type { GetLabelQueueSummaryPort } from "../../ports/in/get-label-queue-summary.port.ts";
import type { EvalRunRepository } from "../../ports/out/eval-run.repository.ts";
import type { EvalTaskReader } from "../../ports/out/eval-task.reader.ts";
import type { JudgedItemReader } from "../../ports/out/judged-item.reader.ts";
import type { LabelRepository } from "../../ports/out/label.repository.ts";
import type { GetLabelQueueSummaryQuery } from "./get-label-queue-summary.query.ts";

export class GetLabelQueueSummaryUseCase implements GetLabelQueueSummaryPort {
  constructor(
    private readonly labels: Pick<LabelRepository, "list">,
    private readonly judgedItems: Pick<JudgedItemReader, "items">,
    private readonly evalTasks: Pick<EvalTaskReader, "rating">,
    private readonly findTaskChain: FindTaskChainPort,
    private readonly evalRuns: Pick<EvalRunRepository, "get">,
  ) {}

  execute({ limit }: GetLabelQueueSummaryQuery): LabelQueueView {
    const queue = queueItems(
      unlabelledItems(this.labels.list(), this.judgedItems.items({})),
      (id) => this.evalTasks.rating(id),
    );
    return queueSummary(queue, {
      ...(limit !== undefined && { limit }),
      hidden: (taskId) =>
        heldOut(
          this.findTaskChain.execute(new FindTaskChainQuery(taskId)),
          (id) => this.evalRuns.get(id)?.suite ?? null,
        ),
    });
  }
}
