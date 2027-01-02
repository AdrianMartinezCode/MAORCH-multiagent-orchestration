export class JudgeSampleCommand {
  constructor(
    readonly target?: string,
    /** Judge the period from this ISO time alone. */
    readonly since?: string,
    /** Judge the stale pairs alone. */
    readonly stale?: boolean,
    /** New judge tasks at most; `SAMPLE_MAX_ITEMS` without it. */
    readonly maxItems?: number,
  ) {}
}
