import type { ChainState, HookContext, Interceptor } from "../interceptor.ts";

/** The hook applies nothing itself: an allow grants Claude Code the permission. */
export const hookExecute: Interceptor<HookContext> = {
  stage: "execute",
  id: "hook:execute",
  core: true,
  async run(state, next) {
    const result = state.result as NonNullable<ChainState["result"]>;
    if (result.decision === "allow")
      state.ctx.effects.push({ kind: "permission" });
    state.outcome = { content: state.text as string, decision: result };
    await next();
  },
};
