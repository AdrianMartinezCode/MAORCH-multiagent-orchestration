export class ListSubagentRunsQuery {
  constructor(
    readonly thread: string,
    readonly agent: string,
    readonly type: string,
  ) {}
}
