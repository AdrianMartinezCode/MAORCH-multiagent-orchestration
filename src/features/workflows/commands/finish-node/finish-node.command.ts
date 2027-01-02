import type { AgentId } from "../../../../core/agent/domain/model/agent-id.ts";
import type { RunValues } from "../../domain/model/run.ts";

export class FinishNodeCommand {
  constructor(
    /** The agent that calls, and the task it calls from. */
    readonly by: { readonly agent: AgentId; readonly task: string },
    readonly outcome: string,
    readonly outputs: RunValues = {},
    /** Which step, when more than one could be meant. */
    readonly step: {
      readonly run?: string;
      readonly node?: string;
      /** For a `for_each`, which is not built yet. */
      readonly item?: number;
    } = {},
    /** Asks the answer to say whether the step was the owner's own. */
    readonly tellOwn?: boolean,
  ) {}
}
