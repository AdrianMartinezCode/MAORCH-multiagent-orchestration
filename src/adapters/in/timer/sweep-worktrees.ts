// The server's hourly timer of the worktree and branch sweep
// (docs/plan/worktree-sweep/spec.md).
import type { Clock } from "../../../core/shared/clock.ts";
import { SweepWorktreesCommand } from "../../../core/worktree/commands/sweep-worktrees/sweep-worktrees.command.ts";
import type { SweepWorktreesPort } from "../../../core/worktree/ports/in/sweep-worktrees.port.ts";

export const SWEEP_MS = 3_600_000;

/**
 * Sweeps now, without waiting for it, then every hour, one at a time; a failure
 * is a warning. The returned stop aborts the running sweep and resolves once it
 * has ended.
 */
export function startSweeps(deps: {
  sweepWorktrees: SweepWorktreesPort;
  clock: Clock;
  warn: (line: string) => void;
}): () => Promise<void> {
  const stop = new AbortController();
  let running: Promise<void> | null = null;
  const tick = () => {
    if (running || stop.signal.aborted) return;
    // The async wrapper turns a sync throw into a rejection.
    running = (async () =>
      deps.sweepWorktrees.execute(new SweepWorktreesCommand(stop.signal)))()
      .then(
        () => {},
        (error) => {
          if (stop.signal.aborted) return;
          const why = error instanceof Error ? error.message : String(error);
          deps.warn(`worktree sweep: ${why}`);
        },
      )
      .finally(() => {
        running = null;
      });
  };
  const cancel = deps.clock.every(SWEEP_MS, tick);
  tick();
  return async () => {
    cancel();
    stop.abort();
    await running;
  };
}
