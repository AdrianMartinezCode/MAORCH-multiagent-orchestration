export class GetEvalRunQuery {
  constructor(
    readonly runId: string,
    /** Asked by an agent or an outside session: a held-out run answers its totals only. */
    readonly outside: boolean = false,
  ) {}
}
