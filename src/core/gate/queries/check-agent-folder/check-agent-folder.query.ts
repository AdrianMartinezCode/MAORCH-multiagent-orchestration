import type { AgentId } from "../../../agent/domain/model/agent-id.ts";

export class CheckAgentFolderQuery {
  constructor(
    readonly agent: AgentId,
    /** A repo's top, as a task's workspace is stored. */
    readonly folder: string,
  ) {}
}
