// The clock of the daily signal check (ADR 0173, E7 §8): it looks every hour
// and asks check-signals the first time it sees a new UTC day.

import type { Clock } from "../../../../../core/shared/clock.ts";
import { CheckSignalsCommand } from "../../../commands/check-signals/check-signals.command.ts";
import type { CheckSignalsPort } from "../../../ports/in/check-signals.port.ts";

const HOUR = 3_600_000;

/**
 * Like the watchdog, it does not keep the process alive. A server that restarts
 * the same day checks again; the dedupe keys make that harmless. Returns the
 * stop function.
 */
export function startSignalCheck(
  checkSignals: CheckSignalsPort,
  clock: Pick<Clock, "now" | "every">,
): () => void {
  let lastDay = "";
  return clock.every(HOUR, () => {
    const now = clock.now();
    const day = new Date(now).toISOString().slice(0, 10);
    if (day === lastDay) return;
    lastDay = day;
    try {
      checkSignals.execute(new CheckSignalsCommand(now));
    } catch (err) {
      process.stderr.write(`signal check: ${String(err)}\n`);
    }
  });
}
