import { isFeatureAction, registry } from "../../../../features/registry.ts";
import type { ChainState, Interceptor } from "../interceptor.ts";
import { sendMessage } from "./send-message.ts";
import { stop } from "./stop.ts";

/**
 * Applies the effect when allowed, or sets the deny outcome, then continues,
 * so later steps see `state.outcome` (ADR 0129). Audit ran before this.
 */
export const executeCall: Interceptor = {
  stage: "execute",
  id: "core:execute",
  core: true,
  async run(state, next) {
    const result = state.result as NonNullable<ChainState["result"]>;
    if (result.decision !== "allow") {
      state.outcome = { content: state.text as string, decision: result };
    } else if (state.handler) {
      const kind = (state.action as NonNullable<ChainState["action"]>).kind;
      state.ctx.effects.push({ kind });
      state.outcome = { content: await state.handler(), decision: result };
    } else {
      const action = state.action as NonNullable<ChainState["action"]>;
      if (isFeatureAction(action)) {
        // Found by call name, as resolve found it (ADR 0128).
        const tool = registry.tools.get(state.call.name);
        if (!tool) return stop(state, `no feature tool ${state.call.name}`);
        state.ctx.effects.push({ kind: action.kind });
        const content = tool.execute(action, state.ctx, result, state);
        state.outcome = { content, decision: result };
      } else {
        state.ctx.effects.push({ kind: action.kind });
        state.outcome =
          action.kind === "send_message"
            ? sendMessage(action, state.ctx, result, state.team)
            : // Nothing builds another core action; this is a guard.
              { content: `error: unsupported action '${action.kind}'` };
      }
    }
    await next();
  },
};
