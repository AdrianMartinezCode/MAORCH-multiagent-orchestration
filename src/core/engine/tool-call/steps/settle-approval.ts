import { SettleApprovalCommand } from "../../../approval/commands/settle-approval/settle-approval.command.ts";
import type {
  ApprovalContext,
  ChainState,
  Interceptor,
} from "../interceptor.ts";
import { labelOf } from "./label-of.ts";

/** Record an `ask` or use a grant (ADR 0037). */
export const settleApproval: Interceptor<ApprovalContext> = {
  stage: "approvals",
  id: "core:approvals",
  core: true,
  async run(state, next) {
    const settled = state.ctx.approvals.settle.execute(
      new SettleApprovalCommand(
        state.input as NonNullable<ChainState["input"]>,
        state.gateResult as NonNullable<ChainState["gateResult"]>,
        labelOf(state),
        state.ctx.trigger,
      ),
    );
    state.result = settled.result;
    state.text = settled.text;
    await next();
  },
};
