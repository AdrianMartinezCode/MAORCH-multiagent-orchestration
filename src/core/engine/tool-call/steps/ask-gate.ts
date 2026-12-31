import type { GateInput } from "../../../gate/domain/model/gate-input.ts";
import type { BaseContext, ChainState, Interceptor } from "../interceptor.ts";

/**
 * Build the gate input now, so facts any `guards` step added reach the gate,
 * then ask the policy decision point (ADR 0128); any path.
 */
export const askGate: Interceptor<BaseContext> = {
  stage: "gate",
  id: "core:gate",
  core: true,
  async run(state, next) {
    const { agent, ...rest } = state.gateBase as NonNullable<
      ChainState["gateBase"]
    >;
    const { action, facts, team } = state;
    const input: GateInput = {
      agent,
      action: action as NonNullable<ChainState["action"]>,
      ...rest,
      ...(facts && { task: facts }),
      ...(team && { team }),
    };
    state.input = input;
    state.gateResult = await state.ctx.gate.decide(input);
    await next();
  },
};
