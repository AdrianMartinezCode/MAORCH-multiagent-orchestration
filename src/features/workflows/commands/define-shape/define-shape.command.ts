import type { ShapeLifetime, ShapeScope } from "../../domain/model/shape.ts";
import type { ShapeRequester } from "../../domain/model/shape-request.ts";

export class DefineShapeCommand {
  constructor(
    readonly by: ShapeRequester,
    /** The shape's content as JSON. */
    readonly content: unknown,
    /** Ephemeral unless asked otherwise. */
    readonly lifetime: ShapeLifetime = "ephemeral",
    /** Of a persistent one; an agent's project and the human's `global` when left out. */
    readonly scope?: ShapeScope,
    /** Checks everything and stores nothing. */
    readonly dryRun = false,
  ) {}
}
