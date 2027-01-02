import type { AgentSpec } from "../../agent/domain/model/agent-spec.ts";
import type { Message } from "../../message/domain/model/message.ts";

export class DecideTurnCommand {
  constructor(
    /** The claimed message whose turn would run. */
    readonly message: Message,
    readonly spec: AgentSpec,
  ) {}
}
