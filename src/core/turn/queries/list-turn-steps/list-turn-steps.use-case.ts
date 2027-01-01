import { TurnNotFoundError } from "../../domain/errors/turn-not-found.error.ts";
import type { TurnStep } from "../../domain/model/turn-step.ts";
import type { ListTurnStepsPort } from "../../ports/in/list-turn-steps.port.ts";
import type { TurnReader } from "../../ports/out/turn.reader.ts";
import type { ListTurnStepsQuery } from "./list-turn-steps.query.ts";

export class ListTurnStepsUseCase implements ListTurnStepsPort {
  constructor(private readonly turns: Pick<TurnReader, "turnSteps">) {}

  execute({ agent, messageId }: ListTurnStepsQuery): TurnStep[] {
    const steps = this.turns.turnSteps(agent, messageId);
    if (!steps) throw new TurnNotFoundError();
    return steps;
  }
}
