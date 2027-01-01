export class ReadTaskEventsQuery {
  constructor(
    readonly id: string,
    /** The last `seq` the reader has; 0 reads from the start. */
    readonly afterSeq: number,
  ) {}
}
