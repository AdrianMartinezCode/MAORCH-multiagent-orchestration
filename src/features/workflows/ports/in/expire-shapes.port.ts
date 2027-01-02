import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { ExpireShapesCommand } from "../../commands/expire-shapes/expire-shapes.command.ts";

/** Answers how many it expired. */
export interface ExpireShapesPort
  extends UseCase<ExpireShapesCommand, number> {}
