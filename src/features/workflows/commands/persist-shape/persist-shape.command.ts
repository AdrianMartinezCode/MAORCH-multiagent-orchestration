import type { ShapeScope } from "../../domain/model/shape.ts";
import type { ShapeRequester } from "../../domain/model/shape-request.ts";

export class PersistShapeCommand {
  constructor(
    readonly by: ShapeRequester,
    /** The ephemeral shape. */
    readonly ref: string,
    /** Its own name and scope when left out. */
    readonly name?: string,
    readonly scope?: ShapeScope,
    /** Checks everything and stores nothing. */
    readonly dryRun = false,
  ) {}
}
