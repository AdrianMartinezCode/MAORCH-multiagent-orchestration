// Runs `runLocked` in its own process: <lockFile> <command> [args...]
import { runLocked } from "../../scripts/lib/suite-lock.ts";

const [lockFile, program, ...args] = process.argv.slice(2);
if (lockFile === undefined || program === undefined) {
  throw new Error("usage: suite-lock-run <lockFile> <command> [args...]");
}
process.exitCode = await runLocked([program, ...args], {
  lockFile,
  worktree: "/holder/wt",
  say: (line) => console.error(line),
});
