export class ReadEventsSinceQuery {
  constructor(
    /** Store-wide: only the events after it. */
    readonly cursor: number,
    readonly limit: number,
  ) {}
}
