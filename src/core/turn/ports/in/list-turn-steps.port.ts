import type { UseCase } from "../../../shared/use-case.ts";
import type { TurnStep } from "../../domain/model/turn-step.ts";
import type { ListTurnStepsQuery } from "../../queries/list-turn-steps/list-turn-steps.query.ts";

/** The steps of one of the agent's turns. Throws TurnNotFoundError. */
export interface ListTurnStepsPort
  extends UseCase<ListTurnStepsQuery, TurnStep[]> {}
