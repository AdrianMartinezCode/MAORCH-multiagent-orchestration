// The label a person gives a judged task (ADR 0162 §5).
import type { Clock } from "../../../../core/shared/clock.ts";
import type { IdGenerator } from "../../../../core/shared/id.generator.ts";
import { LabelError } from "../../domain/errors/label.error.ts";
import { type Split, splitOf } from "../../domain/model/judge.ts";
import type { RecordLabelPort } from "../../ports/in/record-label.port.ts";
import type { EvalTaskReader } from "../../ports/out/eval-task.reader.ts";
import type { LabelRepository } from "../../ports/out/label.repository.ts";
import type { RubricRepository } from "../../ports/out/rubric.repository.ts";
import type { RecordLabelCommand } from "./record-label.command.ts";

export class RecordLabelUseCase implements RecordLabelPort {
  constructor(
    private readonly labels: Pick<LabelRepository, "add">,
    private readonly rubrics: RubricRepository,
    private readonly evalTasks: Pick<EvalTaskReader, "exists">,
    private readonly ids: Pick<IdGenerator, "uuid">,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  execute({ taskId, rubric, verdict, by }: RecordLabelCommand): {
    split: Split;
  } {
    if (verdict !== "pass" && verdict !== "fail") {
      throw new LabelError("verdict", "verdict must be pass or fail");
    }
    if (!this.rubrics.find(rubric)) {
      throw new LabelError("rubric", `rubric: no rubric ${rubric}`);
    }
    if (!this.evalTasks.exists(taskId)) {
      throw new LabelError("task_id", `task_id: no task ${taskId}`);
    }
    const split = splitOf(taskId);
    this.labels.add({
      id: this.ids.uuid(),
      taskId,
      rubric,
      verdict,
      by,
      split,
      at: new Date(this.clock.now()).toISOString(),
    });
    return { split };
  }
}
