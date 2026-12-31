import type { Caller } from "../../../domain/caller.ts";

export class CheckThreadVisibleQuery {
  constructor(
    readonly caller: Caller,
    readonly thread: string,
  ) {}
}
