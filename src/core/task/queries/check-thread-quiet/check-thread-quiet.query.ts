export class CheckThreadQuietQuery {
  constructor(
    readonly thread: string,
    /** Subtasks that do not count as open, by id. */
    readonly ignoreSubtasks: readonly string[] = [],
  ) {}
}
