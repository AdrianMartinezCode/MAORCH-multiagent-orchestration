import type { UseCase } from "../../../shared/use-case.ts";
import type { GetAgentRulesQuery } from "../../queries/get-agent-rules/get-agent-rules.query.ts";

export type AgentRules = { facts: string[]; files: string[] };

export interface GetAgentRulesPort
  extends UseCase<GetAgentRulesQuery, AgentRules> {}
