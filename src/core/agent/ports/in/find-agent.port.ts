import type { UseCase } from "../../../shared/use-case.ts";
import type { AgentSpec } from "../../domain/model/agent-spec.ts";
import type { FindAgentQuery } from "../../queries/find-agent/find-agent.query.ts";

/** The spec of one agent, or null when it does not load. */
export interface FindAgentPort
  extends UseCase<FindAgentQuery, AgentSpec | null> {}
