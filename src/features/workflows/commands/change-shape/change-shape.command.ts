import type { ShapeRequester } from "../../domain/model/shape-request.ts";

export class ChangeShapeCommand {
  constructor(
    readonly by: ShapeRequester,
    readonly ref: string,
    /** The version the change was made from. */
    readonly version: number,
    /** The shape's whole content as JSON. */
    readonly content: unknown,
    /** Checks everything and stores nothing. */
    readonly dryRun = false,
  ) {}
}
