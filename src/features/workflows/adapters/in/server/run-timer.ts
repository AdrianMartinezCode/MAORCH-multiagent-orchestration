// The engine's clock: a tick at once and every 2 seconds, never two at a time.
import { AdvanceOpenRunsCommand } from "../../../commands/advance-open-runs/advance-open-runs.command.ts";
import type { AdvanceOpenRunsPort } from "../../../ports/in/advance-open-runs.port.ts";

const EVERY_MS = 2000;

/** Returns how to stop, which waits for the run that is being advanced. */
export function startRunTimer(
  advanceOpen: AdvanceOpenRunsPort,
  everyMs: number = EVERY_MS,
): () => Promise<void> {
  let stopped = false;
  let running: Promise<void> | undefined;
  const tick = (): void => {
    if (running || stopped) return;
    running = advanceOpen
      .execute(new AdvanceOpenRunsCommand(() => stopped))
      .catch((e) => console.error(`workflow engine: ${e}`))
      .finally(() => {
        running = undefined;
      });
  };
  tick();
  const timer = setInterval(tick, everyMs);
  return async () => {
    stopped = true;
    clearInterval(timer);
    await running;
  };
}
