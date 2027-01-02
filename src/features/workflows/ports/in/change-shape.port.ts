import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { ChangeShapeCommand } from "../../commands/change-shape/change-shape.command.ts";
import type { Shape } from "../../domain/model/shape.ts";

export interface ChangeShapePort extends UseCase<ChangeShapeCommand, Shape> {}
