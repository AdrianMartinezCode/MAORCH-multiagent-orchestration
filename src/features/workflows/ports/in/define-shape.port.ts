import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { DefineShapeCommand } from "../../commands/define-shape/define-shape.command.ts";
import type { Shape } from "../../domain/model/shape.ts";

export interface DefineShapePort extends UseCase<DefineShapeCommand, Shape> {}
