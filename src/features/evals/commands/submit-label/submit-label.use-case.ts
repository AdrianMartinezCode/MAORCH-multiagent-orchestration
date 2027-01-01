// The labeller's answer: the label and the end of its job, in one write (L2).
import type { Clock } from "../../../../core/shared/clock.ts";
import type { IdGenerator } from "../../../../core/shared/id.generator.ts";
import type { UnitOfWork } from "../../../../core/shared/unit-of-work.ts";
import { LABELLER_AGENT } from "../../domain/model/eval-item.ts";
import { splitOf } from "../../domain/model/judge.ts";
import type { CheckLabelAnswerPort } from "../../ports/in/check-label-answer.port.ts";
import type { SubmitLabelPort } from "../../ports/in/submit-label.port.ts";
import type { LabelRepository } from "../../ports/out/label.repository.ts";
import type { LabelJobRepository } from "../../ports/out/label-job.repository.ts";
import { CheckLabelAnswerQuery } from "../../queries/check-label-answer/check-label-answer.query.ts";
import type { SubmitLabelCommand } from "./submit-label.command.ts";

export class SubmitLabelUseCase implements SubmitLabelPort {
  constructor(
    private readonly checkLabelAnswer: CheckLabelAnswerPort,
    private readonly labels: Pick<LabelRepository, "add" | "list">,
    private readonly labelJobs: Pick<LabelJobRepository, "update">,
    private readonly ids: Pick<IdGenerator, "uuid">,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  execute(command: SubmitLabelCommand): { recorded: boolean } {
    const { labelTaskId, verdict, rationale, evidence, model } = command;
    const { job, currentSha } = this.checkLabelAnswer.execute(
      new CheckLabelAnswerQuery(labelTaskId, evidence),
    );
    // A trial has no job.
    if (!job) return { recorded: false };
    const at = new Date(this.clock.now()).toISOString();
    this.unitOfWork.run(() => {
      // An answer at an older version never replaces a label of the current one.
      const outdated =
        job.rubricSha !== currentSha &&
        this.labels
          .list(job.rubric)
          .some((l) => l.taskId === job.taskId && l.rubricSha === currentSha);
      // A human's label stands over this one wherever labels are read.
      if (verdict !== "unsure" && !outdated) {
        this.labels.add({
          id: this.ids.uuid(),
          taskId: job.taskId,
          rubric: job.rubric,
          verdict,
          by: LABELLER_AGENT,
          split: splitOf(job.taskId),
          at,
          rubricSha: job.rubricSha,
          ...(model !== null && { model }),
        });
      }
      this.labelJobs.update(job.id, {
        state: verdict === "unsure" ? "unsure" : "labelled",
        verdict,
        rationale,
        evidence,
        model,
        endedAt: at,
      });
    });
    return { recorded: true };
  }
}
