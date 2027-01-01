// What the evals team reads of the label queue (ADR 0168 §6). A held-out
// trial's task, or one under it, is not shown (ADR 0167).
import {
  type LabelQueueView,
  queueItems,
  queueSummary,
  unlabelledItems,
} from "../../domain/model/label-queue.ts";
import type { GetLabelQueueSummaryPort } from "../../ports/in/get-label-queue-summary.port.ts";
import type { IsHeldOutPort } from "../../ports/in/is-held-out.port.ts";
import type { EvalTaskReader } from "../../ports/out/eval-task.reader.ts";
import type { JudgedItemReader } from "../../ports/out/judged-item.reader.ts";
import type { LabelRepository } from "../../ports/out/label.repository.ts";
import { IsHeldOutQuery } from "../is-held-out/is-held-out.query.ts";
import type { GetLabelQueueSummaryQuery } from "./get-label-queue-summary.query.ts";

export class GetLabelQueueSummaryUseCase implements GetLabelQueueSummaryPort {
  constructor(
    private readonly labels: Pick<LabelRepository, "list">,
    private readonly judgedItems: Pick<JudgedItemReader, "items">,
    private readonly evalTasks: Pick<EvalTaskReader, "rating">,
    private readonly isHeldOut: IsHeldOutPort,
  ) {}

  execute({ limit }: GetLabelQueueSummaryQuery): LabelQueueView {
    const unlabelled = unlabelledItems(
      this.labels.list(),
      this.judgedItems.items({}),
    );
    const tasks = [...new Set(unlabelled.map((j) => j.taskId))];
    const ratings = new Map(tasks.map((id) => [id, this.evalTasks.rating(id)]));
    const hidden = new Set(
      tasks.filter((id) => this.isHeldOut.execute(new IsHeldOutQuery(id))),
    );
    return queueSummary(queueItems(unlabelled, ratings), {
      ...(limit !== undefined && { limit }),
      hidden,
    });
  }
}
