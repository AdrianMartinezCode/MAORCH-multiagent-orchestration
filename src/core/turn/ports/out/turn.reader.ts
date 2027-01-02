import type { AgentId } from "../../../agent/domain/model/agent-id.ts";
import type { AgentActivity } from "../../domain/model/agent-activity.ts";
import type { TurnStep } from "../../domain/model/turn-step.ts";

export interface TurnReader {
  /** Sessions, pending messages and recent turns of one agent (ADR 0045). */
  activity(agent: AgentId, turnLimit?: number): AgentActivity;
  /** What the agent's last turn in the thread answered, or undefined without one. */
  lastAnswer(thread: string, agent: AgentId): string | undefined;
  /** The steps of one turn of the agent, or undefined when the message is not a turn of that agent. */
  turnSteps(agent: AgentId, messageId: string): TurnStep[] | undefined;
}
