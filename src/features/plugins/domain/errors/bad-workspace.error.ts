import { DomainError } from "../../../../core/shared/domain.error.ts";

export class BadWorkspaceError extends DomainError {
  override readonly name = "BadWorkspaceError";
  readonly kind = "invalid";

  constructor(workspace: string, repo: string) {
    super(`workspace ${workspace} is outside the repo ${repo}`);
  }
}
