import { DomainError } from "../../../../core/shared/domain.error.ts";

/** Why an item cannot be labelled, read for labelling or answered. */
export class LabellingRefusedError extends DomainError {
  readonly kind = "invalid";
}
