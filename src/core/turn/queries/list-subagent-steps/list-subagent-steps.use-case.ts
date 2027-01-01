import type { TurnStep } from "../../domain/model/turn-step.ts";
import type { ListSubagentStepsPort } from "../../ports/in/list-subagent-steps.port.ts";
import type { TurnRepository } from "../../ports/out/turn.repository.ts";
import type { ListSubagentStepsQuery } from "./list-subagent-steps.query.ts";

export class ListSubagentStepsUseCase implements ListSubagentStepsPort {
  constructor(private readonly turns: Pick<TurnRepository, "subagentSteps">) {}

  execute({ messageId }: ListSubagentStepsQuery): TurnStep[] {
    return this.turns.subagentSteps(messageId);
  }
}
