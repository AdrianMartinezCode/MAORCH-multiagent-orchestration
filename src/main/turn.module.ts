// The turn's use cases, built by hand (ADR 0206).

import type { GetAgentActivityPort } from "../core/turn/ports/in/get-agent-activity.port.ts";
import type { ListTurnStepsPort } from "../core/turn/ports/in/list-turn-steps.port.ts";
import type { TurnReader } from "../core/turn/ports/out/turn.reader.ts";
import { GetAgentActivityUseCase } from "../core/turn/queries/get-agent-activity/get-agent-activity.use-case.ts";
import { ListTurnStepsUseCase } from "../core/turn/queries/list-turn-steps/list-turn-steps.use-case.ts";

export function turnModule(turnReader: TurnReader): {
  getAgentActivity: GetAgentActivityPort;
  listTurnSteps: ListTurnStepsPort;
} {
  return {
    getAgentActivity: new GetAgentActivityUseCase(turnReader),
    listTurnSteps: new ListTurnStepsUseCase(turnReader),
  };
}
