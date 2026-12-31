import type { AgentId } from "../../../agent/domain/model/agent-id.ts";
import type { UseCase } from "../../../shared/use-case.ts";
import type { ListReachableAgentsQuery } from "../../queries/list-reachable-agents/list-reachable-agents.query.ts";

/** Agent id → the other agents it reaches, sorted. */
export type ReachableAgents = {
  messages: Record<AgentId, AgentId[]>;
  tasks: Record<AgentId, AgentId[]>;
};

export interface ListReachableAgentsPort
  extends UseCase<ListReachableAgentsQuery, ReachableAgents> {}
