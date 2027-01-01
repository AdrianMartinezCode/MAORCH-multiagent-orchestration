import { DomainError } from "../../../../core/shared/domain.error.ts";

export class NotGitRepoError extends DomainError {
  override readonly name = "NotGitRepoError";
  readonly kind = "invalid";

  constructor(path: string) {
    super(`${path} is not a git repo: only a git repo can be registered`);
  }
}
