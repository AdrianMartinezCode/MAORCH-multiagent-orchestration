import type { Caller } from "../../../shared/caller.ts";

export class CheckThreadVisibleQuery {
  constructor(
    readonly caller: Caller,
    readonly thread: string,
  ) {}
}
