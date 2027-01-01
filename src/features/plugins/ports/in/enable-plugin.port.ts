import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { EnablePluginCommand } from "../../commands/enable-plugin/enable-plugin.command.ts";
import type { PluginEntry } from "../../domain/model/plugin.ts";

export interface EnablePluginPort
  extends UseCase<EnablePluginCommand, PluginEntry> {}
