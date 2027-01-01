import { DomainError } from "../../../../core/shared/domain.error.ts";

export class BrokenPluginError extends DomainError {
  override readonly name = "BrokenPluginError";
  readonly kind = "conflict";

  constructor(id: string, path: string) {
    super(`plugin '${id}' is broken: ${path} does not exist`);
  }
}
