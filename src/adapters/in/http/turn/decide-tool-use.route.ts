import type { Context } from "hono";
import type { DecideToolUsePort } from "../../../../core/engine/decide-tool-use/decide-tool-use.port.ts";
import type { OpenTurnRegistry } from "../../../../core/engine/open-turn.registry.ts";
import { toPreToolUseReply } from "../../../out/claude/pre-tool-use.mapper.ts";
import { bearer } from "../auth.ts";
import { DecideToolUseRequest } from "./decide-tool-use.request.ts";

export type HookDeps = {
  turns: OpenTurnRegistry;
  decideToolUse: DecideToolUsePort;
};

/**
 * `POST /gate`: Claude Code's PreToolUse HTTP hook (ADR 0021). The per-turn token,
 * never the body, says which agent is acting.
 */
export async function gateHook(c: Context, deps: HookDeps) {
  const turn = deps.turns.get(bearer(c));
  if (!turn) return c.json({ error: "missing or bad turn token" }, 401);

  const request = DecideToolUseRequest.parse(
    await c.req.json().catch(() => null),
  );
  const decided = await deps.decideToolUse.execute(request.toCommand(turn));
  return c.json(toPreToolUseReply(decided));
}
