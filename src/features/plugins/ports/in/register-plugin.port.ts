import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { RegisterPluginCommand } from "../../commands/register-plugin/register-plugin.command.ts";
import type { PluginEntry } from "../../domain/model/plugin.ts";

export interface RegisterPluginPort
  extends UseCase<RegisterPluginCommand, PluginEntry> {}
