import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { UnregisterPluginCommand } from "../../commands/unregister-plugin/unregister-plugin.command.ts";

export interface UnregisterPluginPort
  extends UseCase<
    UnregisterPluginCommand,
    { id: string; cancelled: string[] }
  > {}
