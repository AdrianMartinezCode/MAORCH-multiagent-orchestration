import { DomainError } from "../../../../core/shared/domain.error.ts";

export class NoLandingWorkspaceError extends DomainError {
  override readonly name = "NoLandingWorkspaceError";
  readonly kind = "invalid";
}
