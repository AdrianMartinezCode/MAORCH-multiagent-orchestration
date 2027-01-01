import { DomainError } from "../../../../core/shared/domain.error.ts";

export class NoManifestError extends DomainError {
  override readonly name = "NoManifestError";
  readonly kind = "invalid";

  constructor(file: string) {
    super(`${file} not found: a plugin repo needs .agentbus/plugin.md`);
  }
}
