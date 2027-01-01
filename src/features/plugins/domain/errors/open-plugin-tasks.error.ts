import { DomainError } from "../../../../core/shared/domain.error.ts";

export class OpenPluginTasksError extends DomainError {
  override readonly name = "OpenPluginTasksError";
  readonly kind = "conflict";

  constructor(
    plugin: string,
    /** The open tasks that stop `unregister`. */
    readonly tasks: readonly string[],
  ) {
    super(
      `plugin '${plugin}' has open tasks: ${tasks.join(", ")}. Wait for them, or remove with --force to cancel them`,
    );
  }
}
