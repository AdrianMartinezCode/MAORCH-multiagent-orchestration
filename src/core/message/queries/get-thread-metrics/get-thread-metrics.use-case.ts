import {
  type InstanceMetrics,
  instanceMetrics,
} from "../../../turn/domain/model/instance-metrics.ts";
import { ThreadNotFoundError } from "../../domain/errors/thread-not-found.error.ts";
import type { GetThreadMetricsPort } from "../../ports/in/get-thread-metrics.port.ts";
import type { ThreadReader } from "../../ports/out/thread.reader.ts";
import type { GetThreadMetricsQuery } from "./get-thread-metrics.query.ts";

export class GetThreadMetricsUseCase implements GetThreadMetricsPort {
  constructor(
    private readonly threads: Pick<
      ThreadReader,
      "threadMessages" | "threadTurnMetrics"
    >,
  ) {}

  execute({ thread }: GetThreadMetricsQuery): InstanceMetrics[] {
    if (this.threads.threadMessages(thread).length === 0) {
      throw new ThreadNotFoundError(thread);
    }
    return instanceMetrics(this.threads.threadTurnMetrics(thread));
  }
}
