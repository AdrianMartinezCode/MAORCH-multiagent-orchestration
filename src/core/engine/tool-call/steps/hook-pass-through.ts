import type { HookContext, Interceptor } from "../interceptor.ts";

/**
 * The agentbus tool gates and records its own action (send_message, remember);
 * recording the pass-through as well would show every send twice. So it stops
 * here, with no settle and no audit.
 */
export const hookPassThrough: Interceptor<HookContext> = {
  stage: "gate",
  id: "hook:pass-through",
  core: true,
  async run(state, next) {
    if (state.gateResult?.rule === "agentbus_tool/1") return;
    await next();
  },
};
