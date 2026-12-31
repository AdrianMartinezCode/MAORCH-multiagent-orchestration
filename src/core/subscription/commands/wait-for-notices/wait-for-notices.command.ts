import type { Subscriber } from "../../domain/model/subscription.ts";

export class WaitForNoticesCommand {
  constructor(
    readonly who: Subscriber,
    readonly waitSeconds: number,
    /** 1000 by default. */
    readonly pollMs?: number,
    readonly signal?: AbortSignal,
  ) {}
}
