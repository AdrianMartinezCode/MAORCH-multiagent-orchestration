// `POST /gate/antigravity`: agy's PreToolUse hook. The call is mapped to a
// Claude tool and decided by decide-tool-use, the same as `POST /gate`; whatever
// cannot be decided is denied. Every call and its decision is kept on the turn,
// for the runner to hold the stream's tool steps against
// (docs/plan/antigravity-cli/spec.md, fail-closed layer 4).
import type { Hono } from "hono";
import { DecideToolUseCommand } from "../../../../core/engine/decide-tool-use/decide-tool-use.command.ts";
import type { HookCall, OpenTurn } from "../../../../core/engine/open-turn.ts";
import { RefuseToolUseCommand } from "../../../../core/engine/refuse-tool-use/refuse-tool-use.command.ts";
import type { RefuseToolUsePort } from "../../../../core/engine/refuse-tool-use/refuse-tool-use.port.ts";
import { keyArgument, mapAgyCall } from "../../../out/antigravity/tool-map.ts";
import { bearer } from "../auth.ts";
import { DecideAntigravityToolUseRequest } from "./decide-antigravity-tool-use.request.ts";
import type { HookDeps } from "./decide-tool-use.route.ts";

/** A decision, and the reason agy's model sees. */
type Reply = { decision: HookCall["decision"]; reason: string };

const RULE = "antigravity_tool_map";

type AntigravityHookDeps = HookDeps & {
  /** For a call the rules never see. */
  refuseToolUse: RefuseToolUsePort;
};

async function decide(
  deps: AntigravityHookDeps,
  turn: OpenTurn,
  request: DecideAntigravityToolUseRequest,
): Promise<Reply> {
  const { tool: name, id, args, cwd } = request;
  const mapped =
    name && args
      ? mapAgyCall(name, args, { cwd, workdir: turn.workdir })
      : { deny: "malformed hook call" };
  if ("deny" in mapped) {
    // The rules never saw this call, so it is audited here.
    deps.refuseToolUse.execute(
      new RefuseToolUseCommand(
        turn.agent.load().id,
        turn.message.id,
        name,
        args ?? {},
        RULE,
      ),
    );
    return { decision: "deny", reason: `denied by ${RULE}: ${mapped.deny}` };
  }
  const { result, text } = await deps.decideToolUse.execute(
    new DecideToolUseCommand(turn, { ...mapped, id }),
  );
  return {
    decision: result.decision === "allow" ? "allow" : "deny",
    reason: text,
  };
}

export function decideAntigravityToolUseRoute(
  app: Hono,
  deps: AntigravityHookDeps,
): void {
  app.post("/gate/antigravity", async (c) => {
    const turn = deps.turns.get(bearer(c));
    if (!turn) return c.json({ error: "missing or bad turn token" }, 401);

    const request = DecideAntigravityToolUseRequest.parse(
      await c.req.json().catch(() => null),
    );
    const reply = await decide(deps, turn, request).catch(
      (e: unknown): Reply => ({
        decision: "deny",
        reason: `the gate failed: ${e instanceof Error ? e.message : String(e)}`,
      }),
    );
    turn.hookCalls.push({
      tool: request.tool,
      key: keyArgument(request.tool, request.args ?? {}),
      decision: reply.decision,
    });
    // agy runs a call only on `auto_approve`; `allow` was never probed.
    return c.json({
      decision: reply.decision === "allow" ? "auto_approve" : "deny",
      reason: reply.reason,
    });
  });
}
