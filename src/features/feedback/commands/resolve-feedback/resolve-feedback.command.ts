import type { AgentId } from "../../../../core/agent/domain/model/agent-id.ts";

export class ResolveFeedbackCommand {
  constructor(
    readonly feedbackId: string,
    /** The curator's thread: its task must be the triage task. */
    readonly thread: string,
    readonly by: AgentId,
    readonly resolution: {
      status: unknown;
      summary: unknown;
      /** Tasks created for a change, to link them. */
      tasks?: unknown;
    },
  ) {}
}
