import { DomainError } from "../../../../core/shared/domain.error.ts";

/** A label that cannot be written; `field` names the input that is wrong. */
export class LabelError extends DomainError {
  readonly kind = "invalid";

  constructor(
    readonly field: "task_id" | "rubric" | "verdict",
    message: string,
  ) {
    super(message);
  }
}
