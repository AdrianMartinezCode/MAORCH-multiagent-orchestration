// The server-start hooks of runs: marks the runs a dead process left `running`
// as `interrupted` and tells their starters (ADR 0162 §6, ADR 0198), and says
// which runs a restart must wait for (ADR 0091).
import { RecoverEvalRunsCommand } from "../../../commands/recover-eval-runs/recover-eval-runs.command.ts";
import type { CountLiveRunsPort } from "../../../ports/in/count-live-runs.port.ts";
import type { RecoverEvalRunsPort } from "../../../ports/in/recover-eval-runs.port.ts";
import { CountLiveRunsQuery } from "../../../queries/count-live-runs/count-live-runs.query.ts";

/**
 * Why a restart must wait: the runs this process works on. A run of another
 * process, such as `pnpm cli evals run`, survives the restart.
 */
export function liveRunsHold(countLiveRuns: CountLiveRunsPort): string | null {
  const live = countLiveRuns.execute(new CountLiveRunsQuery());
  return live ? `${live} eval run(s) in progress` : null;
}

export function recoverRuns(recoverEvalRuns: RecoverEvalRunsPort): void {
  recoverEvalRuns.execute(new RecoverEvalRunsCommand());
}
