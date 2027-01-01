export class GetTaskTraceQuery {
  constructor(
    readonly taskId: string,
    /** Read the steps from here on, from 0. */
    readonly offset?: number,
  ) {}
}
