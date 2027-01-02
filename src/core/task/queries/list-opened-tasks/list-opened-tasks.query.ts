export class ListOpenedTasksQuery {
  constructor(
    /** The conversation that the tasks were opened for. */
    readonly thread: string,
  ) {}
}
