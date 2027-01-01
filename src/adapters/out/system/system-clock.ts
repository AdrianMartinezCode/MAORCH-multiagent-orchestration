import { setTimeout as sleep } from "node:timers/promises";
import type { Clock } from "../../../core/shared/clock.ts";

/** The real clock: `Date.now`, `node:timers/promises` and an unref'd interval. */
export const systemClock: Clock = {
  now: () => Date.now(),
  sleep: (ms, signal) =>
    sleep(ms, undefined, signal ? { signal } : undefined).then(() => {}),
  every: (ms, fn) => {
    const timer = setInterval(fn, ms);
    timer.unref();
    return () => clearInterval(timer);
  },
};
