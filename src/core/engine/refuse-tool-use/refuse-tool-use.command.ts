import type { AgentId } from "../../agent/domain/model/agent-id.ts";

/** A hook's call that is denied before the rules can see it. */
export class RefuseToolUseCommand {
  constructor(
    readonly agent: AgentId,
    /** The message whose turn made the call. */
    readonly messageId: string,
    /** The tool as the CLI names it; empty when unknown. */
    readonly tool: string,
    readonly args: Record<string, unknown>,
    /** What refused the call. */
    readonly rule: string,
  ) {}
}
