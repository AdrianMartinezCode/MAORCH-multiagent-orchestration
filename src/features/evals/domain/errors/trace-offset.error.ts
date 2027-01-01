import { DomainError } from "../../../../core/shared/domain.error.ts";

/** An offset past the last step of a trace. */
export class TraceOffsetError extends DomainError {
  readonly kind = "invalid";
}
