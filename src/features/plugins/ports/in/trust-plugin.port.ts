import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { TrustPluginCommand } from "../../commands/trust-plugin/trust-plugin.command.ts";

export interface TrustPluginPort
  extends UseCase<
    TrustPluginCommand,
    { id: string; files: string[]; hash: string }
  > {}
