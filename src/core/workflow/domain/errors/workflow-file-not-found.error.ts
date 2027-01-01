import { DomainError } from "../../../shared/domain.error.ts";

export class WorkflowFileNotFoundError extends DomainError {
  override readonly name = "WorkflowFileNotFoundError";
  readonly kind = "not_found";

  constructor(file: string, workflow: string) {
    super(`workflow ${workflow} has no file '${file}'`);
  }
}
