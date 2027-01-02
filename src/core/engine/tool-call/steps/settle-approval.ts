import { SettleApprovalCommand } from "../../../approval/commands/settle-approval/settle-approval.command.ts";
import type { ApprovalContext, Interceptor } from "../interceptor.ts";
import { required } from "../required.ts";
import { labelOf } from "./label-of.ts";

/** Record an `ask` or use a grant (ADR 0037). */
export const settleApproval: Interceptor<ApprovalContext> = {
  stage: "approvals",
  id: "core:approvals",
  core: true,
  async run(state, next) {
    const label = labelOf(state);
    const shown = state.whole
      ? { ...label, args: { ...label.args, ...state.whole } }
      : label;
    const settled = state.ctx.approvals.settle.execute(
      new SettleApprovalCommand(
        required(state.input, "input"),
        required(state.gateResult, "gateResult"),
        shown,
        state.ctx.trigger,
      ),
    );
    state.result = settled.result;
    state.text = settled.text;
    await next();
  },
};
