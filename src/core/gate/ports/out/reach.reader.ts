import type { AgentId } from "../../../agent/domain/model/agent-id.ts";

/** Who each agent can reach: agent id → the other agents, sorted. */
export interface ReachReader {
  /** By direct messages; empty while the rules do not load. */
  messages(): Record<AgentId, AgentId[]>;
  /** By tasks it may hand them; empty while the rules do not load. */
  tasks(): Record<AgentId, AgentId[]>;
  /** Whether it may hand a task to anyone; false while the rules do not load. */
  handsTasks(agent: AgentId): boolean;
}
