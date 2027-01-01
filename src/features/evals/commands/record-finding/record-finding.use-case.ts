// `record_finding` (ADR 0162 §6, E4): one finding about a task that exists.

import type { Clock } from "../../../../core/shared/clock.ts";
import type { IdGenerator } from "../../../../core/shared/id.generator.ts";
import { UnknownEvidenceTaskError } from "../../domain/errors/unknown-evidence-task.error.ts";
import type { RecordFindingPort } from "../../ports/in/record-finding.port.ts";
import type { EvalTaskReader } from "../../ports/out/eval-task.reader.ts";
import type { FindingRepository } from "../../ports/out/finding.repository.ts";
import type { RecordFindingCommand } from "./record-finding.command.ts";

export class RecordFindingUseCase implements RecordFindingPort {
  constructor(
    private readonly evalTasks: Pick<EvalTaskReader, "exists">,
    private readonly evalFindings: Pick<FindingRepository, "add">,
    private readonly ids: Pick<IdGenerator, "uuid">,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  execute(command: RecordFindingCommand): { id: string } {
    const { by, taskId, target, label, note } = command;
    if (!this.evalTasks.exists(taskId)) {
      throw new UnknownEvidenceTaskError(taskId);
    }
    const id = this.ids.uuid();
    this.evalFindings.add({
      id,
      taskId,
      target,
      label,
      note: note ?? null,
      by,
      at: new Date(this.clock.now()).toISOString(),
    });
    return { id };
  }
}
