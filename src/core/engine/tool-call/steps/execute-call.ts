import { isFeatureAction, registry } from "../../../../features/registry.ts";
import type { Interceptor } from "../interceptor.ts";
import { required } from "../required.ts";
import { sendMessage } from "./send-message.ts";
import { laterRefusalAsError, stop } from "./stop.ts";

/**
 * Applies the effect when allowed, or sets the deny outcome, then continues,
 * so later steps see `state.outcome` (ADR 0129). Audit ran before this.
 */
export const executeCall: Interceptor = {
  stage: "execute",
  id: "core:execute",
  core: true,
  async run(state, next) {
    const result = required(state.result, "result");
    if (result.decision !== "allow") {
      state.outcome = {
        content: required(state.text, "text"),
        decision: result,
      };
    } else if (state.handler) {
      const { kind } = required(state.action, "action");
      state.ctx.effects.push({ kind });
      state.outcome = { content: await state.handler(), decision: result };
    } else {
      const action = required(state.action, "action");
      if (isFeatureAction(action)) {
        // Found by call name, as resolve found it (ADR 0128).
        const tool = registry.tools.get(state.call.name);
        if (!tool) return stop(state, `no feature tool ${state.call.name}`);
        state.ctx.effects.push({ kind: action.kind });
        const later = laterRefusalAsError(() =>
          tool.execute(action, state.ctx, result, state),
        );
        const made = later instanceof Promise ? await later : later;
        const content =
          typeof made === "string" ? made : `error: ${made.error}`;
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
