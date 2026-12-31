import type { CheckThreadEndedPort } from "../../../task/ports/in/check-thread-ended.port.ts";
import { CheckThreadEndedQuery } from "../../../task/queries/check-thread-ended/check-thread-ended.query.ts";
import type { EndedThread } from "../../domain/model/ended-thread.ts";
import type { DismissStaleWaitsPort } from "../../ports/in/dismiss-stale-waits.port.ts";
import type { DismissThreadWaitsPort } from "../../ports/in/dismiss-thread-waits.port.ts";
import { DismissThreadWaitsCommand } from "../dismiss-thread-waits/dismiss-thread-waits.command.ts";
import type { DismissStaleWaitsCommand } from "./dismiss-stale-waits.command.ts";

/** Runs inside the caller's transaction and publishes nothing. */
export class DismissStaleWaitsUseCase implements DismissStaleWaitsPort {
  constructor(
    private readonly checkThreadEnded: CheckThreadEndedPort,
    private readonly dismissThreadWaits: DismissThreadWaitsPort,
  ) {}

  execute({
    thread,
  }: DismissStaleWaitsCommand): (EndedThread & { why: string }) | null {
    const why = this.checkThreadEnded.execute(
      new CheckThreadEndedQuery(thread),
    );
    if (!why) return null;
    const waits = this.dismissThreadWaits.execute(
      new DismissThreadWaitsCommand(thread, why),
    );
    return { thread, ids: [], why, ...waits };
  }
}
