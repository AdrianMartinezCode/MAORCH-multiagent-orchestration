// `pnpm test`: Vitest, and for a full run only one at a time on this machine
// (ADR 0211). TEST_LOCK_WAIT_SECONDS limits the wait.
import { userInfo } from "node:os";
import { join } from "node:path";
import { isFullRun, runLocked } from "./lib/suite-lock.ts";

// The account's home, not $HOME, so every shell of this user shares one file.
const LOCK_FILE = join(
  userInfo().homedir,
  ".cache/multi-agent-orchestration/test-suite.lock",
);

const args = process.argv.slice(2);
const wait = process.env.TEST_LOCK_WAIT_SECONDS;

process.exitCode = await runLocked(["vitest", "run", ...args], {
  lockFile: isFullRun(args) ? LOCK_FILE : undefined,
  ...(wait ? { maxWaitSeconds: Number(wait) } : {}),
  worktree: join(import.meta.dirname, ".."),
  say: (line) => console.error(line),
});
