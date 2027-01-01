// Whether a labeller's answer can be taken: what `submit_label` asks before the
// gate, and the command asks again.
import type { FindTaskChainPort } from "../../../../core/task/ports/in/find-task-chain.port.ts";
import { FindTaskChainQuery } from "../../../../core/task/queries/find-task-chain/find-task-chain.query.ts";
import { LabellingRefusedError } from "../../domain/errors/labelling-refused.error.ts";
import type { LabelEvidence } from "../../domain/model/label.ts";
import { wrongEvidence } from "../../domain/model/label-evidence.ts";
import type { LabelJob } from "../../domain/model/label-job.ts";
import type { CheckLabelAnswerPort } from "../../ports/in/check-label-answer.port.ts";
import type { GetTaskLabelItemPort } from "../../ports/in/get-task-label-item.port.ts";
import type { ListTasksUnderPort } from "../../ports/in/list-tasks-under.port.ts";
import type { EvalTaskReader } from "../../ports/out/eval-task.reader.ts";
import type { LabelJobRepository } from "../../ports/out/label-job.repository.ts";
import { GetTaskLabelItemQuery } from "../get-task-label-item/get-task-label-item.query.ts";
import { ListTasksUnderQuery } from "../list-tasks-under/list-tasks-under.query.ts";
import type { CheckLabelAnswerQuery } from "./check-label-answer.query.ts";

export class CheckLabelAnswerUseCase implements CheckLabelAnswerPort {
  constructor(
    private readonly getTaskLabelItem: GetTaskLabelItemPort,
    private readonly labelJobs: Pick<LabelJobRepository, "byTask">,
    private readonly listTasksUnder: ListTasksUnderPort,
    private readonly findTaskChain: FindTaskChainPort,
    private readonly evalTasks: Pick<EvalTaskReader, "trajectory">,
  ) {}

  execute({ labelTaskId, evidence }: CheckLabelAnswerQuery): {
    job: LabelJob | null;
    currentSha: string;
  } {
    const current = this.getTaskLabelItem.execute(
      new GetTaskLabelItemQuery(labelTaskId),
    );
    const { item } = current;
    const job = this.labelJobs.byTask(current.labelTaskId);
    if (job && job.state !== "working") {
      throw new LabellingRefusedError("this item was already answered");
    }
    const below = this.listTasksUnder.execute(
      new ListTasksUnderQuery(item.taskId),
    );
    const scope = new Set([item.taskId, ...below.map((t) => t.id)]);
    const wrong = wrongEvidence(
      item,
      this.stepCounts(scope, evidence),
      evidence,
    );
    if (wrong !== null) throw new LabellingRefusedError(wrong);
    return { job, currentSha: item.rubric.sha };
  }

  /** The step count of each task in scope that a step of the evidence names. */
  private stepCounts(
    scope: ReadonlySet<string>,
    evidence: readonly LabelEvidence[],
  ): Map<string, number> {
    const named = new Set(
      evidence.flatMap((e) => (e.kind === "step" ? [e.taskId] : [])),
    );
    const counts = new Map<string, number>();
    for (const id of named) {
      if (!scope.has(id)) continue;
      const task = this.findTaskChain.execute(new FindTaskChainQuery(id))[0];
      if (task) {
        counts.set(id, this.evalTasks.trajectory(task.thread).length);
      }
    }
    return counts;
  }
}
