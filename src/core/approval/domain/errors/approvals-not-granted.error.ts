import type { Caller } from "../../../shared/caller.ts";
import { DomainError } from "../../../shared/domain.error.ts";
import { externalName } from "../../../shared/external-name.ts";

export class ApprovalsNotGrantedError extends DomainError {
  readonly kind = "denied";

  constructor(caller: Caller) {
    const name = externalName(caller) ?? caller;
    super(
      `${caller} may not decide approvals; the human grants it with pnpm cli external grant ${name}`,
    );
  }
}
