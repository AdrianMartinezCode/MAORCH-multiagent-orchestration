import type { HookContext, Interceptor } from "../interceptor.ts";
import { required } from "../required.ts";

/** The hook applies nothing itself: an allow grants Claude Code the permission. */
export const hookExecute: Interceptor<HookContext> = {
  stage: "execute",
  id: "hook:execute",
  core: true,
  async run(state, next) {
    const result = required(state.result, "result");
    if (result.decision === "allow")
      state.ctx.effects.push({ kind: "permission" });
    state.outcome = {
      content: required(state.text, "text"),
      decision: result,
    };
    await next();
  },
};
