import { DomainError } from "../../../shared/domain.error.ts";

export class WorkflowNotFoundError extends DomainError {
  readonly kind = "not_found";

  constructor(name: string) {
    super(`no workflow '${name}'`);
  }
}
