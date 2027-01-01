import type { Action } from "../../../gate/domain/model/action.ts";
import type { GateResult } from "../../../gate/domain/model/gate-result.ts";
import type { ChainContext, ToolOutcome } from "../interceptor.ts";

/** The effect of `send_message`: queue the envelope; the commit sends it. */
export function sendMessage(
  action: Extract<Action, { kind: "send_message" }>,
  ctx: ChainContext,
  result: GateResult,
  team: string | undefined,
): ToolOutcome {
  const { spec, trigger } = ctx;
  ctx.outgoing.push({
    thread: trigger.thread,
    from: spec.id,
    to: action.to,
    kind: "tell",
    replyTo: trigger.id,
    body: action.body,
    hops: trigger.hops + 1,
    ...(team && { team }),
  });
  return {
    content: `sent to ${action.to}${team ? ` (team ${team})` : ""}`,
    decision: result,
  };
}
