export class ListRecentTasksQuery {
  constructor(
    /** How many finished tasks to return; unfinished ones are all returned. */
    readonly limit: number,
  ) {}
}
