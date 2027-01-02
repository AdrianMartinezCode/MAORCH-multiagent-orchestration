import type { AgentId } from "../../../../core/agent/domain/model/agent-id.ts";
import type { Decision } from "../../domain/model/run-hold.ts";

export class DecideNodeCommand {
  constructor(
    /** The owner, from its task, or the human. */
    readonly by: { readonly agent: AgentId; readonly task: string } | "human",
    readonly runId: string,
    readonly node: string,
    readonly decision: Decision,
    readonly options: {
      /** For a `for_each`, which is not built yet. */
      readonly item?: number;
      /** The approval that `again` needs was given. */
      readonly approved?: boolean;
    } = {},
  ) {}
}
