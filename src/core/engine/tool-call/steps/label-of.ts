import { actionLabel } from "../../../gate/domain/model/audit-entry.ts";
import type { BaseContext, ChainState } from "../interceptor.ts";
import { required } from "../required.ts";

/** How approvals and audit name the call: its label, or the action's kind and arguments. */
export function labelOf<C extends BaseContext>(state: ChainState<C>) {
  return state.label ?? actionLabel(required(state.action, "action"));
}
