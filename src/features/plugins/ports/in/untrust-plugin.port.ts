import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { UntrustPluginCommand } from "../../commands/untrust-plugin/untrust-plugin.command.ts";

export interface UntrustPluginPort
  extends UseCase<UntrustPluginCommand, void> {}
