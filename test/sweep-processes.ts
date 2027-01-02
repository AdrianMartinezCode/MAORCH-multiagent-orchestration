import type { ProcessScan } from "../src/adapters/out/git/sweep-in-use.ts";

/** A scan that sees no process, for sweep tests that must not read `/proc`. */
export const noProcesses = async (): Promise<ProcessScan> => ({
  processes: [],
  blind: [],
  unread: 0,
});
