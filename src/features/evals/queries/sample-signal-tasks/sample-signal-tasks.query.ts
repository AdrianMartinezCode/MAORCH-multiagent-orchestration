export class SampleSignalTasksQuery {
  constructor(
    /** An agent id or `team:<id>`. */
    readonly target: string,
    /** An ISO time; without it, every task. */
    readonly since?: string,
    /** How many tasks at most; 10 without it. */
    readonly n?: number,
  ) {}
}
