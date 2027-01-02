import type { ThreadContext } from "../../../gate/domain/model/gate-input.ts";
import type { GetThreadContextPort } from "../../ports/in/get-thread-context.port.ts";
import type { ThreadReader } from "../../ports/out/thread.reader.ts";
import type { GetThreadContextQuery } from "./get-thread-context.query.ts";

/** The gate's view of the thread a message belongs to (ADR 0035). */
export class GetThreadContextUseCase implements GetThreadContextPort {
  constructor(
    private readonly threads: Pick<
      ThreadReader,
      "threadTurns" | "threadTainted"
    >,
  ) {}

  execute({ message }: GetThreadContextQuery): ThreadContext {
    return {
      id: message.thread,
      hops: message.hops,
      turns: this.threads.threadTurns(message.thread),
      tainted: this.threads.threadTainted(message.thread),
    };
  }
}
