import type { Caller } from "../../../shared/caller.ts";

export class ReadTaskFeedQuery {
  constructor(
    readonly caller: Caller,
    /** Store-wide: the feed reads the events after it. */
    readonly cursor: number,
  ) {}
}
