import { ClaudeNoteReviewerGateway } from "../features/feedback/adapters/out/claude/claude-note-reviewer.gateway.ts";
import { ClaudeReactionReaderGateway } from "../features/feedback/adapters/out/claude/claude-reaction-reader.gateway.ts";

/**
 * What a started server gives feedback to reach the `claude` command with
 * (ADR 0172, 0184). Nothing else builds these for the features.
 */
export function feedbackGatewaysModule() {
  return {
    reactionReader: new ClaudeReactionReaderGateway(),
    noteReviewer: new ClaudeNoteReviewerGateway(),
  };
}
