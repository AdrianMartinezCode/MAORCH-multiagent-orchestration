// The gate's use cases, built by hand (ADR 0206).

import type { EffectSink } from "../core/app/chain/types.ts";
import { AuthorizeActionUseCase } from "../core/gate/commands/authorize-action/authorize-action.use-case.ts";
import type { AuthorizeActionPort } from "../core/gate/ports/in/authorize-action.port.ts";
import type { ActionPolicy } from "../core/gate/ports/out/action.policy.ts";
import type { AuditLog } from "../core/gate/ports/out/audit.log.ts";

export function gateModule({
  gate,
  store,
  effects,
}: {
  gate: ActionPolicy;
  store: Pick<AuditLog, "audit">;
  /** Records the effects the chain applied; tests pass one. */
  effects?: EffectSink;
}): { authorizeAction: AuthorizeActionPort } {
  return {
    authorizeAction: new AuthorizeActionUseCase(gate, store, effects),
  };
}
