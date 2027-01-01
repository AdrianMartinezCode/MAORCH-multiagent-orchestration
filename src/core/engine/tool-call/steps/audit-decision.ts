import { auditEntry } from "../../../gate/domain/model/audit-entry.ts";
import type { BaseContext, Interceptor } from "../interceptor.ts";
import { required } from "../required.ts";
import { labelOf } from "./label-of.ts";

/** One audit row per decided call, allow or not (ADR 0010); any path. */
export const auditDecision: Interceptor<BaseContext> = {
  stage: "audit",
  id: "core:audit",
  core: true,
  async run(state, next) {
    const result = required(state.result, "result");
    const { agentId, messageId } = state.ctx;
    state.ctx.audit(auditEntry(agentId, labelOf(state), result, messageId));
    await next();
  },
};
