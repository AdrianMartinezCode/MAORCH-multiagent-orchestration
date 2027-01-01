import type { UseCase } from "../../../shared/use-case.ts";
import type { TurnStep } from "../../domain/model/turn-step.ts";
import type { ListSubagentStepsQuery } from "../../queries/list-subagent-steps/list-subagent-steps.query.ts";

/**
 * The steps of the turn that delivered a message that tell what its subagents
 * did, in order; none when no turn committed.
 */
export interface ListSubagentStepsPort
  extends UseCase<ListSubagentStepsQuery, TurnStep[]> {}
