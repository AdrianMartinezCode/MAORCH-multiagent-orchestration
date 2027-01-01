import type { AgentId } from "../../../agent/domain/model/agent-id.ts";
import type { AgentActivity } from "../../domain/model/agent-activity.ts";
import type { TurnStep } from "../../domain/model/turn-step.ts";

export interface TurnReader {
  /** Sessions, pending messages and recent turns of one agent (ADR 0045). */
  activity(agent: AgentId, turnLimit?: number): AgentActivity;
  /** The steps of one turn of the agent, or undefined when the message is not a turn of that agent. */
  turnSteps(agent: AgentId, messageId: string): TurnStep[] | undefined;
}
