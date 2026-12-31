import type { HookContext, Interceptor } from "../interceptor.ts";

/** The call becomes the Claude tool action, named `tool:<name>`. */
export const hookResolve: Interceptor<HookContext> = {
  stage: "resolve",
  id: "hook:resolve",
  core: true,
  async run(state, next) {
    const { name: tool, args: input } = state.call;
    const action = { kind: "tool" as const, tool, input };
    state.action = action;
    state.label = { action: `tool:${tool}`, args: input };
    state.gateBase = state.ctx.gateBase;
    await next();
  },
};
