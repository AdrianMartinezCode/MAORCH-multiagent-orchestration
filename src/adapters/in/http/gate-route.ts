import type { Context } from "hono";
import { DecideToolUseCommand } from "../../../core/engine/decide-tool-use/decide-tool-use.command.ts";
import type { DecideToolUsePort } from "../../../core/engine/decide-tool-use/decide-tool-use.port.ts";
import type { OpenTurnRegistry } from "../../../core/engine/open-turn.registry.ts";
import { toPreToolUseReply } from "../../out/claude/pre-tool-use.mapper.ts";
import { bearer } from "./auth.ts";

export type HookDeps = {
  turns: OpenTurnRegistry;
  decideToolUse: DecideToolUsePort;
};

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * `POST /gate`: Claude Code's PreToolUse HTTP hook (ADR 0021). The per-turn token,
 * never the body, says which agent is acting.
 */
export async function gateHook(c: Context, deps: HookDeps) {
  const turn = deps.turns.get(bearer(c));
  if (!turn) return c.json({ error: "missing or bad turn token" }, 401);

  const body = await c.req.json().catch(() => null);
  if (
    !isRecord(body) ||
    typeof body.tool_name !== "string" ||
    !isRecord(body.tool_input)
  ) {
    return c.json(
      { error: "expected a PreToolUse body with tool_name and tool_input" },
      400,
    );
  }
  const use = {
    tool: body.tool_name,
    input: body.tool_input,
    id: typeof body.tool_use_id === "string" ? body.tool_use_id : "",
    ...(typeof body.agent_id === "string" && { subagent: body.agent_id }),
  };
  const decided = await deps.decideToolUse.execute(
    new DecideToolUseCommand(turn, use),
  );
  return c.json(toPreToolUseReply(decided));
}
