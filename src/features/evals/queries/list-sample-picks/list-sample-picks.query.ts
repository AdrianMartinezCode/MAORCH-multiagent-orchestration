export class ListSamplePicksQuery {
  constructor(
    /** The period's picks come from tasks created at or after this. */
    readonly since: string,
    readonly target: string | undefined,
    /** Take the sample of the period. */
    readonly period: boolean,
    /** Take the stale pairs (ADR 0183). */
    readonly stale: boolean,
    /** Leaves out tasks and judge rows created at or after it. */
    readonly until?: string,
  ) {}
}
