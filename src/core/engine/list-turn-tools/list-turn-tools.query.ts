import type { AgentSpec } from "../../agent/domain/model/agent-spec.ts";

export class ListTurnToolsQuery {
  constructor(
    readonly spec: AgentSpec,
    /** The thread the turn runs in. */
    readonly thread: string,
  ) {}
}
