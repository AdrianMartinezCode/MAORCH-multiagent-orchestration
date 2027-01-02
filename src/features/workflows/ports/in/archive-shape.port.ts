import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { ArchiveShapeCommand } from "../../commands/archive-shape/archive-shape.command.ts";
import type { ShapeSummary } from "../../domain/model/shape.ts";

export interface ArchiveShapePort
  extends UseCase<ArchiveShapeCommand, ShapeSummary> {}
