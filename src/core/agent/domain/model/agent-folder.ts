import type { AgentId } from "./agent-id.ts";

/** Where an agent is on disk. */
export type AgentFolder = {
  readonly id: AgentId;
  readonly dir: string;
  /** Where agents' notes live (ADR 0125). */
  readonly memoryRoot: string;
};
