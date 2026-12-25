// Weekly judging on a server (ADR 0185): a tick now and every 10 seconds; the
// pace of one start a minute is the job's own (app/weekly.ts).
import type { TaskServiceDeps } from "../../../core/app/task-service.ts";
import { weeklyJudging } from "../app/weekly.ts";
import { judgeDeps } from "./service.ts";

export const JUDGE_EVERY_MS = 10_000;

/**
 * Ticks until the returned function stops it; a tick that fails is logged and
 * the next one runs.
 */
export function startJudging(deps: TaskServiceDeps): () => void {
  const made = judgeDeps(deps);
  const judging = weeklyJudging(made);
  const tick = () => {
    // The profile files are read once per tick, so an edit applies.
    made.profile = judgeDeps(deps).profile;
    judging.tick().catch((err) => {
      process.stderr.write(`weekly judging: ${String(err)}\n`);
    });
  };
  tick();
  return deps.clock.every(JUDGE_EVERY_MS, tick);
}
