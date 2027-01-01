import type { ToolUseDecision } from "../../../core/engine/decide-tool-use/decide-tool-use.port.ts";

/** What a PreToolUse hook answers, over HTTP or in the SDK's process. */
export type PreToolUseReply = {
  hookSpecificOutput: {
    hookEventName: "PreToolUse";
    permissionDecision: "allow" | "deny";
    permissionDecisionReason: string;
  };
};

/**
 * Allow or deny, with the reason Claude sees. An `ask` is a deny whose reason
 * says to end the turn and wait (ADR 0037).
 */
export function toPreToolUseReply({
  result,
  text,
}: ToolUseDecision): PreToolUseReply {
  return {
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: result.decision === "allow" ? "allow" : "deny",
      permissionDecisionReason: text,
    },
  };
}
