import type { AgentActivity } from "../../domain/model/agent-activity.ts";
import type { GetAgentActivityPort } from "../../ports/in/get-agent-activity.port.ts";
import type { TurnReader } from "../../ports/out/turn.reader.ts";
import type { GetAgentActivityQuery } from "./get-agent-activity.query.ts";

export class GetAgentActivityUseCase implements GetAgentActivityPort {
  constructor(private readonly turns: Pick<TurnReader, "activity">) {}

  execute({ agent }: GetAgentActivityQuery): AgentActivity {
    return this.turns.activity(agent);
  }
}
