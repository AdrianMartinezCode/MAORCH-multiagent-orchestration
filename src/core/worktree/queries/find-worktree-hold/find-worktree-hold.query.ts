export class FindWorktreeHoldQuery {
  /** Epoch ms; the clock of the grace periods. */
  constructor(readonly now: number) {}
}
