import { threadBusy } from "../../../task/domain/model/task-run.ts";
import type { CheckThreadBusyPort } from "../../ports/in/check-thread-busy.port.ts";
import type { ThreadReader } from "../../ports/out/thread.reader.ts";
import type { CheckThreadBusyQuery } from "./check-thread-busy.query.ts";

export class CheckThreadBusyUseCase implements CheckThreadBusyPort {
  constructor(private readonly threads: Pick<ThreadReader, "threadMessages">) {}

  execute({ thread }: CheckThreadBusyQuery): boolean {
    return threadBusy(this.threads.threadMessages(thread));
  }
}
