export class FindLandingQuery {
  constructor(
    readonly agentId: string,
    readonly threadId: string,
    /** The branch to fast-forward. */
    readonly branch: string,
    /** The task's stored workspace; undefined when it has none. */
    readonly checkout: string | undefined,
  ) {}
}
