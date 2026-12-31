import type { Caller } from "../../../domain/caller.ts";

export class ReadTaskFeedQuery {
  constructor(
    readonly caller: Caller,
    /** Store-wide: the feed reads the events after it. */
    readonly cursor: number,
  ) {}
}
