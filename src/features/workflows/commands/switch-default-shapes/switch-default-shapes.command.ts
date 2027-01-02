import type { ShapeActor } from "../../domain/model/shape-access.ts";

export class SwitchDefaultShapesCommand {
  constructor(
    readonly actor: ShapeActor,
    /** Null for all the defaults. */
    readonly name: string | null,
    readonly on: boolean,
  ) {}
}
