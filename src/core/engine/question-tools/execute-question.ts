import type { FeatureTool } from "../../../features/types.ts";
import { asAsk } from "./question-action.ts";

/** Holds the question on the turn; the turn's commit stores it with the turn (ADR 0055). */
export const executeQuestion: NonNullable<FeatureTool["execute"]> = (
  action,
  ctx,
) => {
  const a = asAsk(action);
  const id = ctx.ids.shortId();
  ctx.questions.push({
    id,
    agent: ctx.spec.id,
    thread: ctx.trigger.thread,
    messageId: ctx.trigger.id,
    question: a.question,
    options: a.options,
    multiple: a.multiple,
  });
  return `asked (question ${id}); end your turn, the answer arrives as a message`;
};
