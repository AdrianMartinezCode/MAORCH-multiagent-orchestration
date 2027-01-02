// The clock of the weekly judging (ADR 0227): a call when the server starts and
// every 10 seconds, which `judge-week` does. A call lasts as long as its judge
// task, and one made meanwhile returns at once.
import type { Clock } from "../../../../../core/shared/clock.ts";
import { JudgeWeekCommand } from "../../../commands/judge-week/judge-week.command.ts";
import type { JudgeWeekPort } from "../../../ports/in/judge-week.port.ts";

export const JUDGE_EVERY_MS = 10_000;

/**
 * Ticks now and every 10 seconds; a tick that fails is logged and the next one
 * runs. Returns the stop function.
 */
export function startJudging(
  judgeWeek: JudgeWeekPort,
  clock: Pick<Clock, "now" | "every">,
): () => void {
  const tick = () => {
    judgeWeek.execute(new JudgeWeekCommand()).catch((err) => {
      process.stderr.write(`weekly judging: ${String(err)}\n`);
    });
  };
  tick();
  return clock.every(JUDGE_EVERY_MS, tick);
}
