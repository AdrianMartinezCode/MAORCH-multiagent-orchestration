import type { AgentSpec } from "../../../core/agent/domain/model/agent-spec.ts";
import type { Fact, FieldSpec } from "../../types.ts";
import { handlesFeedback } from "../domain/model/handles-feedback.ts";

export {
  type FeedbackSpec,
  handlesFeedback,
} from "../domain/model/handles-feedback.ts";

/** Gets the feedback tools and may propose memory notes for other agents (ADR 0126). */
export const HANDLES_FEEDBACK: FieldSpec = {
  key: "handles_feedback",
  type: "boolean",
  specKey: "handlesFeedback",
};

/** `handles_feedback(Agent)` for an agent with the key set to true. */
export const feedbackFacts = (spec: AgentSpec): Fact[] =>
  handlesFeedback(spec) ? [{ name: "handles_feedback", args: [spec.id] }] : [];
