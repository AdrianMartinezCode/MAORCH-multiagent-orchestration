// `POST /gate/antigravity`: agy's PreToolUse hook. The call is mapped to a
// Claude tool and decided by decide-tool-use, the same as `POST /gate`; whatever
// cannot be decided is denied. Every call and its decision is kept on the turn,
// for the runner to hold the stream's tool steps against
// (docs/plan/antigravity-cli/spec.md, fail-closed layer 4).
import type { Context } from "hono";
import { DecideToolUseCommand } from "../../../core/engine/decide-tool-use/decide-tool-use.command.ts";
import type { HookCall, OpenTurn } from "../../../core/engine/open-turn.ts";
import type { AuditEntry } from "../../../core/gate/domain/model/audit-entry.ts";
import {
  isRecord,
  keyArgument,
  mapAgyCall,
} from "../../out/antigravity/tool-map.ts";
import { bearer } from "./auth.ts";
import type { HookDeps } from "./gate-route.ts";

/** A decision, and the reason agy's model sees. */
type Reply = { decision: HookCall["decision"]; reason: string };

const RULE = "antigravity_tool_map";

type AntigravityHookDeps = HookDeps & {
  /** For a call the rules never see. */
  audit: (entry: AuditEntry) => void;
};

async function decide(
  deps: AntigravityHookDeps,
  turn: OpenTurn,
  name: string,
  call: Record<string, unknown>,
  cwd: unknown,
): Promise<Reply> {
  const { id, args } = call;
  const mapped =
    name && isRecord(args)
      ? mapAgyCall(name, args, { cwd, workdir: turn.workdir })
      : { deny: "malformed hook call" };
  if ("deny" in mapped) {
    // The rules never saw this call, so it is audited here.
    deps.audit({
      agent: turn.agent.load().id,
      action: `tool:${name || "unknown"}`,
      args: isRecord(args) ? args : {},
      decision: "deny",
      rule: RULE,
      messageId: turn.message.id,
    });
    return { decision: "deny", reason: `denied by ${RULE}: ${mapped.deny}` };
  }
  const use = { ...mapped, id: typeof id === "string" ? id : "" };
  const { result, text } = await deps.decideToolUse.execute(
    new DecideToolUseCommand(turn, use),
  );
  return {
    decision: result.decision === "allow" ? "allow" : "deny",
    reason: text,
  };
}

export async function antigravityGateHook(
  c: Context,
  deps: AntigravityHookDeps,
) {
  const turn = deps.turns.get(bearer(c));
  if (!turn) return c.json({ error: "missing or bad turn token" }, 401);

  const body: unknown = await c.req.json().catch(() => null);
  const hook = isRecord(body) ? body : {};
  const call = isRecord(hook.toolCall) ? hook.toolCall : {};
  const name = typeof call.name === "string" ? call.name : "";
  const reply = await decide(deps, turn, name, call, hook.cwd).catch(
    (e: unknown): Reply => ({
      decision: "deny",
      reason: `the gate failed: ${e instanceof Error ? e.message : String(e)}`,
    }),
  );
  turn.hookCalls.push({
    tool: name,
    key: keyArgument(name, isRecord(call.args) ? call.args : {}),
    decision: reply.decision,
  });
  // agy runs a call only on `auto_approve`; `allow` was never probed.
  return c.json({
    decision: reply.decision === "allow" ? "auto_approve" : "deny",
    reason: reply.reason,
  });
}
