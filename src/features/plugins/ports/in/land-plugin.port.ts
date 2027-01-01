import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { LandPluginCommand } from "../../commands/land-plugin/land-plugin.command.ts";
import type { Landed } from "../../domain/model/landing.ts";

export interface LandPluginPort extends UseCase<LandPluginCommand, Landed> {}
