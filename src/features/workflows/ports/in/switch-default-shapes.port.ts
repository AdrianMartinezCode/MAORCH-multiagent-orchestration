import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { SwitchDefaultShapesCommand } from "../../commands/switch-default-shapes/switch-default-shapes.command.ts";
import type { DefaultSwitched } from "../../domain/model/default-shape.ts";

/** Throws `ShapeRefusedError` for an agent, and for a name that is no default. */
export interface SwitchDefaultShapesPort
  extends UseCase<SwitchDefaultShapesCommand, DefaultSwitched> {}
