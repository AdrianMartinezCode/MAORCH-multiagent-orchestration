import type { AgentId } from "../../../../core/agent/domain/model/agent-spec.ts";
import type { RunValues } from "../../domain/model/run.ts";

export class FinishNodeCommand {
  constructor(
    /** The agent that calls, and the task it calls from. */
    readonly by: { readonly agent: AgentId; readonly task: string },
    readonly outcome: string,
    readonly outputs: RunValues = {},
  ) {}
}
