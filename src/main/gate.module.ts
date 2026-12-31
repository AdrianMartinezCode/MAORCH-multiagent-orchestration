// The gate's use cases, built by hand (ADR 0206).

import { AuthorizeActionUseCase } from "../core/gate/commands/authorize-action/authorize-action.use-case.ts";
import type { AuthorizeActionPort } from "../core/gate/ports/in/authorize-action.port.ts";
import type { ActionPolicy } from "../core/gate/ports/out/action.policy.ts";
import type { AuditLog } from "../core/gate/ports/out/audit.log.ts";

export function gateModule({
  gate,
  store,
}: {
  gate: ActionPolicy;
  store: Pick<AuditLog, "audit">;
}): { authorizeAction: AuthorizeActionPort } {
  return {
    authorizeAction: new AuthorizeActionUseCase(gate, store),
  };
}
