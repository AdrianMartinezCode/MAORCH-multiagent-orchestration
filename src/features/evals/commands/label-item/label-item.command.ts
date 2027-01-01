import { LABELLER_AGENT } from "../../domain/model/eval-item.ts";

export class LabelItemCommand {
  constructor(
    /** `"<task_id>:<rubric>"`. */
    readonly ref: string,
    /** Makes only the task, so its answer is recorded nowhere. */
    readonly trial: boolean = false,
    readonly agent: string = LABELLER_AGENT,
  ) {}
}
