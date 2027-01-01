import type { Caller } from "../../../shared/caller.ts";

export class WatchTaskQuery {
  constructor(
    readonly caller: Caller,
    readonly id: string,
    readonly afterSeq?: number,
    readonly waitSeconds?: number,
    readonly signal?: AbortSignal,
  ) {}
}
