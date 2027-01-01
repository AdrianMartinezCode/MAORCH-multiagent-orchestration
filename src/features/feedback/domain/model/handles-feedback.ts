import type { AgentSpec } from "../../../../core/agent/domain/model/agent-spec.ts";

/** A spec with the key this feature sets. */
export type FeedbackSpec = AgentSpec & { handlesFeedback?: boolean };

/** Whether the agent has `handles_feedback: true`. */
export const handlesFeedback = (spec: AgentSpec): boolean =>
  (spec as FeedbackSpec).handlesFeedback === true;
