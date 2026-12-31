import type { AgentId, TeamId } from "./agent-id.ts";

/** A team as `list_agents` returns it next to the agents (ADR 0096). */
export type TeamEntry = {
  id: TeamId;
  name: string;
  description: string;
  lead: AgentId;
  /** Every member, the lead first. */
  members: AgentId[];
  /** Whether the lead accepts tasks from this caller, so `team:<id>` works. */
  acceptsTasks: boolean;
};
