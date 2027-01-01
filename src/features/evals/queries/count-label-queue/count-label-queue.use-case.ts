// The nav's "N to label": the queue's length without building its items.
import { unlabelledItems } from "../../domain/model/label-queue.ts";
import type { CountLabelQueuePort } from "../../ports/in/count-label-queue.port.ts";
import type { JudgedItemReader } from "../../ports/out/judged-item.reader.ts";
import type { LabelRepository } from "../../ports/out/label.repository.ts";
import type { CountLabelQueueQuery } from "./count-label-queue.query.ts";

export class CountLabelQueueUseCase implements CountLabelQueuePort {
  constructor(
    private readonly labels: Pick<LabelRepository, "list">,
    private readonly judgedItems: Pick<JudgedItemReader, "items">,
  ) {}

  execute(_query: CountLabelQueueQuery): number {
    return unlabelledItems(this.labels.list(), this.judgedItems.items({}))
      .length;
  }
}
