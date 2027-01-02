import {
  DomainError,
  type ErrorKind,
} from "../../../../core/shared/domain.error.ts";

/** A request the view cannot answer: a target that is not there, or a bad option. */
export class ScorecardsError extends DomainError {
  readonly kind: ErrorKind;

  constructor(
    readonly code: "not_found" | "bad_request",
    message: string,
  ) {
    super(message);
    this.name = "ScorecardsError";
    this.kind = code === "not_found" ? "not_found" : "invalid";
  }
}
