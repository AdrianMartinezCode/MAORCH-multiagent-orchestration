// The step of the chain for the rated agent's review of a proposed note
// (ADR 0184). It acts only on the gate's `ask` from amend_memory/4 and turns
// what the use case answers into the chain's state.

import type {
  BaseContext,
  ChainState,
  Interceptor,
} from "../../../../../core/engine/tool-call/interceptor.ts";
import type { GateInput } from "../../../../../core/gate/domain/model/gate-input.ts";
import { ReviewNoteCommand } from "../../../commands/review-note/review-note.command.ts";
import { REVIEW_RULE } from "../../../domain/model/proposed-note.ts";
import type { FeedbackAction } from "./feedback.tools.ts";

export const noteReviewStep: Interceptor<BaseContext> = {
  stage: "gate",
  id: "feedback:note-review",
  async run(state, next) {
    const asked = state.gateResult;
    const action = state.action as unknown as FeedbackAction | undefined;
    if (
      asked?.decision !== "ask" ||
      asked.rule !== REVIEW_RULE ||
      action?.kind !== "amend_memory"
    ) {
      return next();
    }
    // Only a bus tool call proposes a note, so this is the bus call's state.
    const bus = state as unknown as ChainState;
    const { ctx } = bus;
    const input = bus.input as GateInput;
    const outcome = await ctx.features.feedback.reviewNote.execute(
      new ReviewNoteCommand(
        action,
        {
          agent: input.agent,
          thread: ctx.trigger.thread,
          messageId: ctx.trigger.id,
          key: ctx.approvals.actionKeys.keyOf(input),
        },
        ctx.agent.memoryRoot,
      ),
    );
    if (outcome.answer === "refused") {
      // Denied first, so it is audited, then the text says why in place of the rule.
      bus.gateResult = { decision: "deny", rule: REVIEW_RULE };
      await next();
      bus.outcome = { ...bus.outcome, content: outcome.text };
      return;
    }
    if (outcome.answer === "granted") {
      // The gate now finds the grant, and settle uses it.
      bus.gateResult = await ctx.gate.decide(input);
    }
    if (outcome.answer === "unsure") {
      // The approval card prints its arguments, so the human sees the review.
      const { kind, ...args } = action;
      bus.label = { action: kind, args: { ...args, review: outcome.review } };
    }
    await next();
  },
};
