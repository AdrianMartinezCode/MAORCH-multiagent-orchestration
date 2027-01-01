import type { AgentSpec } from "../../../../core/agent/domain/model/agent-spec.ts";

/** What of a turn says which memory it reads and writes. */
export type MemoryTurn = {
  agent: Pick<AgentSpec, "id" | "workspace">;
  /** The trigger's thread: it decides the project. */
  thread: string;
  memoryRoot: string;
};
