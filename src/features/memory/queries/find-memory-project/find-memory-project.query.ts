export class FindMemoryProjectQuery {
  constructor(
    readonly agent: string,
    /** The repo of the task's workspace. */
    readonly workspace: string,
    readonly memoryRoot: string,
  ) {}
}
