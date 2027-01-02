import type { ShapeRequester } from "../../domain/model/shape-request.ts";

export class ArchiveShapeCommand {
  constructor(
    readonly by: ShapeRequester,
    readonly ref: string,
    /** Brings it back instead. */
    readonly restore = false,
  ) {}
}
