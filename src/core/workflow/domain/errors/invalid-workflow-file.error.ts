import { DomainError } from "../../../shared/domain.error.ts";

/** A path that cannot name a file of a workflow. */
export class InvalidWorkflowFileError extends DomainError {
  override readonly name = "InvalidWorkflowFileError";
  readonly kind = "invalid";

  constructor(file: string, workflow: string) {
    super(
      `'${file}' is not a file of workflow ${workflow}: use a relative .md path from its router`,
    );
  }
}
