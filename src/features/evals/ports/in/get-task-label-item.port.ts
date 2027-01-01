import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { EvalItem } from "../../domain/model/judge.ts";
import type { GetTaskLabelItemQuery } from "../../queries/get-task-label-item/get-task-label-item.query.ts";

/**
 * The item a labelling task names, untrimmed, with that task. Throws
 * LabellingRefusedError, EvalItemRefusedError or HeldOutTaskError.
 */
export interface GetTaskLabelItemPort
  extends UseCase<
    GetTaskLabelItemQuery,
    { item: EvalItem; labelTaskId: string }
  > {}
