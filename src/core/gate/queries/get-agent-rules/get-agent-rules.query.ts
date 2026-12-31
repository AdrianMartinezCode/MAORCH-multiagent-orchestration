import type { AgentSpec } from "../../../agent/domain/model/agent-spec.ts";

export class GetAgentRulesQuery {
  constructor(
    /** The agent's definition; none when it is broken. */
    readonly spec?: AgentSpec,
  ) {}
}
