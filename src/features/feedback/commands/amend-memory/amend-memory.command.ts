import type { AgentId } from "../../../../core/agent/domain/model/agent-id.ts";
import type { AmendMemory } from "../../domain/model/proposed-note.ts";

export class AmendMemoryCommand {
  constructor(
    readonly action: AmendMemory,
    /** The curator. */
    readonly by: AgentId,
    readonly memoryRoot: string,
  ) {}
}
