// Whether a labeller's answer can be taken: what `submit_label` asks before the
// gate, and the command asks again.
import type { FindAgentPort } from "../../../../core/agent/ports/in/find-agent.port.ts";
import { FindAgentQuery } from "../../../../core/agent/queries/find-agent/find-agent.query.ts";
import type { FindTaskChainPort } from "../../../../core/task/ports/in/find-task-chain.port.ts";
import type { ListSubtasksPort } from "../../../../core/task/ports/in/list-subtasks.port.ts";
import { FindTaskChainQuery } from "../../../../core/task/queries/find-task-chain/find-task-chain.query.ts";
import { ListSubtasksQuery } from "../../../../core/task/queries/list-subtasks/list-subtasks.query.ts";
import { LabellingRefusedError } from "../../domain/errors/labelling-refused.error.ts";
import { isLabeller, tasksUnder } from "../../domain/model/eval-item.ts";
import { wrongEvidence } from "../../domain/model/label-evidence.ts";
import type { LabelJob } from "../../domain/model/label-job.ts";
import type { CheckLabelAnswerPort } from "../../ports/in/check-label-answer.port.ts";
import type { GetTaskLabelItemPort } from "../../ports/in/get-task-label-item.port.ts";
import type { EvalTaskReader } from "../../ports/out/eval-task.reader.ts";
import type { LabelJobRepository } from "../../ports/out/label-job.repository.ts";
import { GetTaskLabelItemQuery } from "../get-task-label-item/get-task-label-item.query.ts";
import type { CheckLabelAnswerQuery } from "./check-label-answer.query.ts";

export class CheckLabelAnswerUseCase implements CheckLabelAnswerPort {
  constructor(
    private readonly getTaskLabelItem: GetTaskLabelItemPort,
    private readonly labelJobs: Pick<LabelJobRepository, "byTask">,
    private readonly listSubtasks: ListSubtasksPort,
    private readonly findTaskChain: FindTaskChainPort,
    private readonly findAgent: FindAgentPort,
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
    const below = tasksUnder(
      item.taskId,
      (id) => this.listSubtasks.execute(new ListSubtasksQuery(id)),
      (agent) =>
        isLabeller(agent, this.findAgent.execute(new FindAgentQuery(agent))),
    );
    const scope = new Set([item.taskId, ...below.map((t) => t.id)]);
    const stepsOf = (id: string): number | null => {
      const task = scope.has(id)
        ? this.findTaskChain.execute(new FindTaskChainQuery(id))[0]
        : undefined;
      return task ? this.evalTasks.trajectory(task.thread).length : null;
    };
    const wrong = wrongEvidence(item, stepsOf, evidence);
    if (wrong !== null) throw new LabellingRefusedError(wrong);
    return { job, currentSha: item.rubric.sha };
  }
}
