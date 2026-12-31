import type { UseCase } from "../../../shared/use-case.ts";
import type { AgentEntry } from "../../domain/model/agent-entry.ts";
import type { ListAgentsQuery } from "../../queries/list-agents/list-agents.query.ts";

export interface ListAgentsPort
  extends UseCase<ListAgentsQuery, AgentEntry[]> {}
