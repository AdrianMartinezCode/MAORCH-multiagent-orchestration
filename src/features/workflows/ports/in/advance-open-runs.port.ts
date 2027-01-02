/** Advances every open run once, the oldest first, one after another. */
export interface AdvanceOpenRunsPort {
  /** `stopped` is asked before each run. */
  execute(stopped?: () => boolean): Promise<void>;
}
