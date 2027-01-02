import { DomainError } from "../../../../core/shared/domain.error.ts";
import { INVESTIGATOR } from "../model/investigation.ts";

export class NoInvestigatorError extends DomainError {
  readonly kind = "invalid";

  constructor() {
    super(`no agent ${INVESTIGATOR} to investigate`);
  }
}
