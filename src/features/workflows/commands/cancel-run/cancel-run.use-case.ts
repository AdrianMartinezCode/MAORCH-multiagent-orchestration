// `cancel-run`: the run and every run nested in it are canceled, their attempts
// end and their tasks are canceled, all in one transaction.
import type { Clock } from "../../../../core/shared/clock.ts";
import type { UnitOfWork } from "../../../../core/shared/unit-of-work.ts";
import { RunConflictError } from "../../domain/errors/run-conflict.error.ts";
import { RunNotFoundError } from "../../domain/errors/run-not-found.error.ts";
import { runsBelow, treeCostUsd } from "../../domain/model/run-tree.ts";
import type { CancelRunPort } from "../../ports/in/cancel-run.port.ts";
import type {
  Announce,
  NodeTaskGateway,
} from "../../ports/out/node-task.gateway.ts";
import type { OwnerTaskReader } from "../../ports/out/owner-task.reader.ts";
import type { OwnerThreadGateway } from "../../ports/out/owner-thread.gateway.ts";
import type { RunRepository } from "../../ports/out/run.repository.ts";
import type { StepQuestionGateway } from "../../ports/out/step-question.gateway.ts";
import type { CancelRunCommand } from "./cancel-run.command.ts";

export class CancelRunUseCase implements CancelRunPort {
  constructor(
    private readonly runs: Pick<
      RunRepository,
      "get" | "save" | "ofOwnerTask" | "attempts" | "changeAttempt"
    >,
    private readonly ownerTasks: OwnerTaskReader,
    private readonly nodeTasks: Pick<NodeTaskGateway, "cancel" | "state">,
    private readonly ownerThreads: Pick<OwnerThreadGateway, "send">,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Pick<Clock, "now">,
    private readonly questions: Pick<StepQuestionGateway, "withdraw">,
  ) {}

  execute(command: CancelRunCommand): boolean {
    const announcements: Announce[] = [];
    const canceled = this.unitOfWork.run(() =>
      this.cancel(command, announcements),
    );
    for (const announce of announcements) announce();
    return canceled;
  }

  private cancel(
    { runId, by, task, reason, ownTreeOnly }: CancelRunCommand,
    announcements: Announce[],
  ): boolean {
    const run = this.runs.get(runId);
    if (!run) throw new RunNotFoundError(runId);
    const owner = this.ownerTasks.find(run.ownerTask);
    const itself = by === run.ownerAgent && task === run.ownerTask;
    const outside = ownTreeOnly && !owner?.chain.includes(task ?? "");
    const allowed = by === "human" || owner?.requesters.includes(by);
    if (!itself && (!allowed || outside)) {
      throw new RunNotFoundError(runId);
    }
    const why = reason ? `: ${reason}` : "";
    // A nested run may be canceled alone: its outer step is then held.
    if (run.status !== "open") return false;

    const at = new Date(this.clock.now()).toISOString();
    const all = this.runs.ofOwnerTask(run.ownerTask);
    for (const { id, status } of [run, ...runsBelow(all, run.id)]) {
      if (status !== "open") continue;
      this.endAttempts(id, run.ownerTask, by, at, announcements, why);
      const held = this.runs.get(id);
      const saved =
        held && this.runs.save({ ...held, status: "canceled", endedAt: at });
      if (!saved) {
        throw new RunConflictError(`The run \`${id}\` changed; cancel again.`);
      }
    }
    // Whoever cancels its own run knows of it.
    if (!itself && owner) {
      const body = `Your workflow run \`${run.id}\` was canceled by ${by}${why}. Its tasks are canceled too.`;
      announcements.push(
        this.ownerThreads.send(owner.thread, owner.agent, body),
      );
    }
    return true;
  }

  private endAttempts(
    runId: string,
    ownerTask: string,
    by: string,
    at: string,
    announcements: Announce[],
    why: string,
  ): void {
    for (const attempt of this.runs.attempts(runId)) {
      if (attempt.state === "ended") continue;
      let { costUsd } = attempt;
      if (attempt.state === "running" && attempt.by?.kind === "question") {
        announcements.push(this.questions.withdraw(ownerTask, attempt.by.id));
      }
      if (attempt.by?.kind === "task") {
        const { id } = attempt.by;
        announcements.push(
          this.nodeTasks.cancel(id, by, `the run ${runId} was canceled${why}`),
        );
        costUsd = this.nodeTasks.state(id)?.costUsd ?? costUsd;
      }
      // The nested runs end after this one, so their steps are still counted.
      if (attempt.by?.kind === "run") {
        costUsd = treeCostUsd(
          attempt.by.id,
          (id) => this.runs.attempts(id),
          (id) => this.nodeTasks.state(id)?.costUsd,
        );
      }
      this.runs.changeAttempt({
        ...attempt,
        state: "ended",
        error: "the run was canceled",
        costUsd,
        endedAt: at,
      });
    }
  }
}
