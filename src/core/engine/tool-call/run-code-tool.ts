// Runs a tool from the agent's `agent.ts` (ADR 0082), once the chain has
// allowed it as `custom_tool` (ADR 0128). Unlike sends, the effect is not held
// for the commit, so a retried turn may run it again.

import type { AgentTool } from "../../agent/domain/model/agent-code.ts";
import type { ToolCall } from "../../turn/domain/model/tool-call.ts";
import type { ToolCallContext } from "./tool-call-context.ts";

/** The tool's result as text; a throw becomes `error: <message>`. */
export async function runCodeTool(
  tool: AgentTool,
  call: ToolCall,
  ctx: ToolCallContext,
): Promise<string> {
  const { spec, trigger } = ctx;
  try {
    const value = await tool.run(call.args, {
      agent: spec.id,
      thread: trigger.thread,
      messageId: trigger.id,
      dir: spec.dir,
    });
    return typeof value === "string" ? value : (JSON.stringify(value) ?? "");
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return `error: ${message}`;
  }
}
