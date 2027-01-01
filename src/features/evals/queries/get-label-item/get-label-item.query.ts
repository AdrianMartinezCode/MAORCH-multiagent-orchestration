export class GetLabelItemQuery {
  constructor(
    readonly labelTaskId: string | null,
    /** A task under the item's, to read its trace. */
    readonly taskId?: string,
    /** The step to read from, counted from 0. */
    readonly offset?: number,
    /** Only the short item, as a judge reads it. */
    readonly trimmed?: boolean,
  ) {}
}
