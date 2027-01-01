// The clock of the labelling dispatcher (L2): a round when the server starts and
// every 5 minutes, which `dispatch-labelling` does.
import type { Clock } from "../../../../../core/shared/clock.ts";
import { DispatchLabellingCommand } from "../../../commands/dispatch-labelling/dispatch-labelling.command.ts";
import type { DispatchLabellingPort } from "../../../ports/in/dispatch-labelling.port.ts";

export const LABEL_EVERY_MS = 5 * 60_000;

/**
 * Ticks now and every 5 minutes; a tick that fails is logged and the next one
 * runs. Returns the stop function.
 */
export function startLabelling(
  dispatchLabelling: DispatchLabellingPort,
  clock: Pick<Clock, "now" | "every">,
): () => void {
  const tick = () => {
    try {
      dispatchLabelling.execute(new DispatchLabellingCommand(clock.now()));
    } catch (err) {
      process.stderr.write(`labelling: ${String(err)}\n`);
    }
  };
  tick();
  return clock.every(LABEL_EVERY_MS, tick);
}
