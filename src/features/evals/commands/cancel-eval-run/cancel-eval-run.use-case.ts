// The agent that started a run stops it (ADR 0168 §3): the trial in flight is
// canceled and the rest are skipped. The gate lets the evals leads in; whose run
// it is stays here.
import { DomainError } from "../../../../core/shared/domain.error.ts";
import { CancelTaskCommand } from "../../../../core/task/commands/cancel-task/cancel-task.command.ts";
import type { CancelTaskPort } from "../../../../core/task/ports/in/cancel-task.port.ts";
import { EvalRunNotFoundError } from "../../domain/errors/eval-run-not-found.error.ts";
import { EvalRunNotRunningError } from "../../domain/errors/eval-run-not-running.error.ts";
import { NotYourEvalRunError } from "../../domain/errors/not-your-eval-run.error.ts";
import type { CancelEvalRunPort } from "../../ports/in/cancel-eval-run.port.ts";
import type { EvalRunRepository } from "../../ports/out/eval-run.repository.ts";
import type { EvalRunRegistry } from "../start-eval-run/eval-run.registry.ts";
import type { CancelEvalRunCommand } from "./cancel-eval-run.command.ts";

export class CancelEvalRunUseCase implements CancelEvalRunPort {
  constructor(
    private readonly evalRuns: Pick<EvalRunRepository, "get">,
    private readonly registry: EvalRunRegistry,
    private readonly cancelTask: CancelTaskPort,
  ) {}

  execute({ runId, caller }: CancelEvalRunCommand): void {
    const run = this.evalRuns.get(runId);
    if (!run) throw new EvalRunNotFoundError(runId);
    if (run.createdBy !== caller) throw new NotYourEvalRunError(runId);
    if (run.status !== "running") {
      throw new EvalRunNotRunningError(`run ${runId} is already ${run.status}`);
    }
    const live = this.registry.get(runId);
    if (!live) {
      throw new EvalRunNotRunningError(
        `run ${runId} is not running on this server`,
      );
    }
    if (live.canceled) return;
    this.registry.cancel(runId);
    const { taskId } = live;
    if (!taskId) return;
    // Not waited for: the run's loop sees the task end.
    void (async () =>
      this.cancelTask.execute(
        new CancelTaskCommand(`evals:${runId}`, taskId),
      ))().catch((e) => {
      // A refusal means there is nothing left to cancel. Nobody else sees the rest.
      if (e instanceof DomainError) return;
      console.error(
        `evals: cancel of task ${taskId} of run ${runId} failed:`,
        e,
      );
    });
  }
}
