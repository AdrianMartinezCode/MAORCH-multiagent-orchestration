import { DomainError } from "../../../../core/shared/domain.error.ts";

export class OutsideHomeError extends DomainError {
  override readonly name = "OutsideHomeError";
  readonly kind = "invalid";

  constructor(path: string) {
    super(
      `${path} is outside the home folder: only a repo under ~ can be registered`,
    );
  }
}
