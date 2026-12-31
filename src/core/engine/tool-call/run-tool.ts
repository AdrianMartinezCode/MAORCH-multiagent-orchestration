import { registry } from "../../../features/registry.ts";
import type { ToolCall } from "../../turn/domain/model/tool-call.ts";
import { CORE_STEPS } from "./core-steps.ts";
import type { ChainState, ToolOutcome } from "./interceptor.ts";
import { newEffectSink, runChain } from "./tool-call-chain.ts";
import type { ToolCallContext } from "./tool-call-context.ts";

/**
 * Checks one tool call (a bus tool such as `send_message` or the task tools, a
 * feature's tool, or one of the agent's code tools) with the
 * gate and applies it if allowed. Shared by native turns and the agentbus MCP
 * endpoint, so both kinds of agent get the same checks, texts and guarantees.
 * Every kind, capability tools too, runs on the interceptor chain (ADR 0128).
 */
export async function runTool(
  call: ToolCall,
  ctx: ToolCallContext,
): Promise<ToolOutcome> {
  const state: ChainState = {
    call,
    ctx: {
      ...ctx,
      path: ctx.path ?? "native",
      effects: ctx.effects ?? newEffectSink(),
      agentId: ctx.spec.id,
      messageId: ctx.trigger.id,
    },
  };
  await runChain([...CORE_STEPS, ...registry.interceptors], state);
  return state.outcome ?? { content: `error: unknown tool '${call.name}'` };
}
