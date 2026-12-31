import type { ModelRequest, RouteContext } from "./model-call.ts";
import { estimateTokens } from "./model-chain.ts";
import type { RouterEntry, RuleWhen } from "./models-config.ts";

// The rules of a task router (ADR 0062): the first rule whose conditions all
// hold picks the target, else the default.

/** Whether every condition `when` gives holds for this call. */
export function ruleMatches(
  when: RuleWhen,
  ctx: RouteContext | undefined,
  tokens: number,
): boolean {
  if (when.agent && !(ctx && when.agent.includes(ctx.agent))) return false;
  if (when.tags && !(ctx && when.tags.some((t) => ctx.tags.includes(t)))) {
    return false;
  }
  if (when.from && !(ctx && when.from.includes(ctx.from))) return false;
  if (when.match && !(ctx && new RegExp(when.match, "i").test(ctx.body))) {
    return false;
  }
  if (when.minTokens !== undefined && tokens < when.minTokens) return false;
  if (when.maxTokens !== undefined && tokens > when.maxTokens) return false;
  return true;
}

/** The rule and target for a call. */
export function pickRoute(
  router: RouterEntry,
  req: ModelRequest,
): { rule: string; target: string } {
  const tokens = estimateTokens(req);
  for (const rule of router.rules) {
    if (ruleMatches(rule.when, req.context, tokens)) {
      return { rule: rule.name, target: rule.use };
    }
  }
  return { rule: "default", target: router.default };
}
