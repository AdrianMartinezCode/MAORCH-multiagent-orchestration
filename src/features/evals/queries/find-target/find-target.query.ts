export class FindTargetQuery {
  constructor(
    /** An agent id or `team:<id>`. */
    readonly target: string,
  ) {}
}
