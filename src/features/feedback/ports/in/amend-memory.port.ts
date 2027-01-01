import type { AgentId } from "../../../../core/agent/domain/model/agent-id.ts";
import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { AmendMemoryCommand } from "../../commands/amend-memory/amend-memory.command.ts";

/** What happened to the note; the entry point words it. */
export type AmendedMemory = {
  outcome: "saved" | "already_saved" | "removed";
  /** Notes in the topic afterwards. */
  notes: number;
  /** The rated agent. */
  agent: AgentId;
};

export interface AmendMemoryPort
  extends UseCase<AmendMemoryCommand, AmendedMemory> {}
