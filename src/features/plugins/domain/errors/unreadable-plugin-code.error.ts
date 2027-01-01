import { DomainError } from "../../../../core/shared/domain.error.ts";

/** Code under `.agentbus/` that cannot be read, so it cannot be pinned (ADR 0154). */
export class UnreadablePluginCodeError extends DomainError {
  override readonly name = "UnreadablePluginCodeError";
  readonly kind = "conflict";
}
