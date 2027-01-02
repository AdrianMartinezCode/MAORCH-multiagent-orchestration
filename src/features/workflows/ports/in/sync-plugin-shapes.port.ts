import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { SyncPluginShapesCommand } from "../../commands/sync-plugin-shapes/sync-plugin-shapes.command.ts";
import type { PluginSync } from "../../domain/model/plugin-shape.ts";

export interface SyncPluginShapesPort
  extends UseCase<SyncPluginShapesCommand, PluginSync> {}
