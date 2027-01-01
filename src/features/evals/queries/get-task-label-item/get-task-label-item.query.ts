export class GetTaskLabelItemQuery {
  /** The task the labeller works on; null outside a task. */
  constructor(readonly labelTaskId: string | null) {}
}
