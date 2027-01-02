import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { PersistShapeCommand } from "../../commands/persist-shape/persist-shape.command.ts";
import type { Shape } from "../../domain/model/shape.ts";

export interface PersistShapePort
  extends UseCase<PersistShapeCommand, Shape> {}
