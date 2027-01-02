export class ListWeekItemsQuery {
  constructor(
    /** The week's start, included. */
    readonly since: string,
    /** The week's end, excluded. */
    readonly until: string,
  ) {}
}
