// The item the labeller's current task names. Neither `get_label_item` nor
// `submit_label` takes it as an argument: the task's input does.
import type { FindTaskChainPort } from "../../../../core/task/ports/in/find-task-chain.port.ts";
import { FindTaskChainQuery } from "../../../../core/task/queries/find-task-chain/find-task-chain.query.ts";
import { HeldOutTaskError } from "../../domain/errors/held-out-task.error.ts";
import { LabellingRefusedError } from "../../domain/errors/labelling-refused.error.ts";
import type { EvalItem } from "../../domain/model/judge.ts";
import { itemRefOf } from "../../domain/model/label-job.ts";
import type { GetEvalItemPort } from "../../ports/in/get-eval-item.port.ts";
import type { GetTaskLabelItemPort } from "../../ports/in/get-task-label-item.port.ts";
import type { IsHeldOutPort } from "../../ports/in/is-held-out.port.ts";
import { GetEvalItemQuery } from "../get-eval-item/get-eval-item.query.ts";
import { IsHeldOutQuery } from "../is-held-out/is-held-out.query.ts";
import type { GetTaskLabelItemQuery } from "./get-task-label-item.query.ts";

export class GetTaskLabelItemUseCase implements GetTaskLabelItemPort {
  constructor(
    private readonly findTaskChain: FindTaskChainPort,
    private readonly getEvalItem: GetEvalItemPort,
    private readonly isHeldOut: IsHeldOutPort,
  ) {}

  execute({ labelTaskId }: GetTaskLabelItemQuery): {
    item: EvalItem;
    labelTaskId: string;
  } {
    const chainOf = (id: string) =>
      this.findTaskChain.execute(new FindTaskChainQuery(id));
    const ref = itemRefOf(
      labelTaskId ? chainOf(labelTaskId)[0]?.input : undefined,
    );
    if (!labelTaskId || ref === null) {
      throw new LabellingRefusedError(
        'your task names no item: it needs a line "Label item <task_id>:<rubric>."',
      );
    }
    const item = this.getEvalItem.execute(new GetEvalItemQuery(ref));
    if (this.isHeldOut.execute(new IsHeldOutQuery(item.taskId))) {
      throw new HeldOutTaskError(item.taskId);
    }
    return { item, labelTaskId };
  }
}
