import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { SyncDefaultShapesCommand } from "../../commands/sync-default-shapes/sync-default-shapes.command.ts";
import type { DefaultSync } from "../../domain/model/default-shape.ts";

export interface SyncDefaultShapesPort
  extends UseCase<SyncDefaultShapesCommand, DefaultSync> {}
