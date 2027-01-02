import type { AgentId } from "../../../../core/agent/domain/model/agent-id.ts";
import type { StepDecision } from "../../domain/model/engine-decide.ts";

export class DecideNodeCommand {
  constructor(
    /** The owner, from its task, or the human. */
    readonly by: { readonly agent: AgentId; readonly task: string } | "human",
    readonly runId: string,
    readonly node: string,
    readonly decision: StepDecision,
    readonly options: {
      /** The item of a `for_each`, 1 for the first. */
      readonly item?: number;
      /** The approval that `again` needs was given. */
      readonly approved?: boolean;
      /** Only checks: answers as it would, and stores nothing. */
      readonly dryRun?: boolean;
    } = {},
  ) {}
}
