import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { DisablePluginCommand } from "../../commands/disable-plugin/disable-plugin.command.ts";
import type { PluginEntry } from "../../domain/model/plugin.ts";

export interface DisablePluginPort
  extends UseCase<DisablePluginCommand, PluginEntry> {}
