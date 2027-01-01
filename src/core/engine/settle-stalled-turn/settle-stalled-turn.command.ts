import type { ActiveMessage } from "../../message/domain/model/message.ts";
import type { StallKind } from "../../task/domain/model/task-stall.ts";

/** One message the watchdog found stalled, as it was when found. */
export class SettleStalledTurnCommand {
  constructor(
    readonly message: ActiveMessage,
    readonly kind: StallKind,
    readonly minutes: number,
  ) {}
}
