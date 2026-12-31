import type { Caller } from "../../../domain/caller.ts";
import { DomainError } from "../../../shared/domain.error.ts";

export class ApprovalsNotGrantedError extends DomainError {
  readonly kind = "denied";

  constructor(caller: Caller) {
    const name = caller.replace(/^external:/, "");
    super(
      `${caller} may not decide approvals; the human grants it with pnpm cli external grant ${name}`,
    );
  }
}
