// The judged items that wait for the human's label (ADR 0162 §5).
import type { LabelQueueItem } from "../../domain/model/calibration.ts";
import {
  DEFAULT_QUEUE_LIMIT,
  queueItems,
  unlabelledItems,
} from "../../domain/model/label-queue.ts";
import type { ListLabelQueuePort } from "../../ports/in/list-label-queue.port.ts";
import type { EvalTaskReader } from "../../ports/out/eval-task.reader.ts";
import type { JudgedItemReader } from "../../ports/out/judged-item.reader.ts";
import type { LabelRepository } from "../../ports/out/label.repository.ts";
import type { ListLabelQueueQuery } from "./list-label-queue.query.ts";

export class ListLabelQueueUseCase implements ListLabelQueuePort {
  constructor(
    private readonly labels: Pick<LabelRepository, "list">,
    private readonly judgedItems: Pick<JudgedItemReader, "items">,
    private readonly evalTasks: Pick<EvalTaskReader, "rating">,
  ) {}

  execute({ limit }: ListLabelQueueQuery): LabelQueueItem[] {
    return queueItems(
      unlabelledItems(this.labels.list(), this.judgedItems.items({})),
      (id) => this.evalTasks.rating(id),
    ).slice(0, limit ?? DEFAULT_QUEUE_LIMIT);
  }
}
