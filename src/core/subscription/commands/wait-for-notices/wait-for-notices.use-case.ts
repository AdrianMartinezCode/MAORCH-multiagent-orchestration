import type { Clock } from "../../../../ports/clock.ts";
import {
  MAX_NOTICE_WAIT_SECONDS,
  type WaitResult,
} from "../../domain/model/notice.ts";
import type { DeliverNoticesPort } from "../../ports/in/deliver-notices.port.ts";
import type { FindPendingNoticesPort } from "../../ports/in/find-pending-notices.port.ts";
import type { WaitForNoticesPort } from "../../ports/in/wait-for-notices.port.ts";
import { FindPendingNoticesQuery } from "../../queries/find-pending-notices/find-pending-notices.query.ts";
import { DeliverNoticesCommand } from "../deliver-notices/deliver-notices.command.ts";
import type { WaitForNoticesCommand } from "./wait-for-notices.command.ts";

/**
 * Waits up to `waitSeconds` for a notice that wakes. Returns at once for a
 * session that follows nothing, and holds no transaction while it waits.
 */
export class WaitForNoticesUseCase implements WaitForNoticesPort {
  constructor(
    private readonly findPendingNotices: FindPendingNoticesPort,
    private readonly deliverNotices: DeliverNoticesPort,
    private readonly clock: Pick<Clock, "now" | "sleep">,
  ) {}

  async execute({
    who,
    waitSeconds,
    pollMs,
    signal,
  }: WaitForNoticesCommand): Promise<WaitResult> {
    const until =
      this.clock.now() + Math.min(waitSeconds, MAX_NOTICE_WAIT_SECONDS) * 1000;
    for (;;) {
      const pending = this.findPendingNotices.execute(
        new FindPendingNoticesQuery(who),
      );
      if (!pending) return { subscribed: false, notices: [] };
      // A client that has gone hears nothing: delivering would mark it as told.
      if (signal?.aborted) return { subscribed: true, notices: [] };
      // A backlog past one scan is delivered as is, so later events get looked at.
      if (pending.notices.some((n) => n.wakes) || !pending.complete) {
        const notices = this.deliverNotices.execute(
          new DeliverNoticesCommand(who),
        );
        return { subscribed: true, notices };
      }
      if (this.clock.now() >= until) {
        return { subscribed: true, notices: [] };
      }
      await this.clock.sleep(pollMs ?? 1000, signal).catch(() => {});
    }
  }
}
