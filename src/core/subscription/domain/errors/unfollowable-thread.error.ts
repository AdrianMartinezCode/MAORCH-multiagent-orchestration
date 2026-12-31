import { DomainError } from "../../../shared/domain.error.ts";

export class UnfollowableThreadError extends DomainError {
  readonly kind = "invalid";

  constructor() {
    super("you may follow only the threads of your tasks: thread:task:<id>");
  }
}
