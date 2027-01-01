export class GetPlanQuery {
  constructor(
    /** The folder of the workflow the call names. */
    readonly dir: string,
    /** The thread the call comes from: a task's thread. */
    readonly thread: string,
    readonly agent: string,
    /** The run's task; picked from the caller's when absent. */
    readonly taskId?: string,
  ) {}
}
