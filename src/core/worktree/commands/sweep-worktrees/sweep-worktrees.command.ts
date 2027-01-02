/** One whole sweep: it removes, pushes and opens draft PRs. */
export class SweepWorktreesCommand {
  constructor(
    /** Aborted: nothing further is changed. */
    readonly signal?: AbortSignal,
  ) {}
}
