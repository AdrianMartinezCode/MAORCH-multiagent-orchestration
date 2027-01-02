// The body of `PUT /api/workflow-shapes/:ref`.
import { z } from "zod";
import { wrongShape } from "../../../../../adapters/in/http/error.mapper.ts";
import { ChangeShapeCommand } from "../../../commands/change-shape/change-shape.command.ts";

const schema = z.object({
  version: z.number().int().positive(),
  shape: z.unknown().optional(),
});

export class ChangeShapeRequest {
  private constructor(private readonly data: z.infer<typeof schema>) {}

  static parse(body: unknown): ChangeShapeRequest {
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      throw wrongShape(
        'expected JSON { "version": <the one it was based on>, "shape": {…} }',
      );
    }
    return new ChangeShapeRequest(parsed.data);
  }

  toCommand(ref: string): ChangeShapeCommand {
    return new ChangeShapeCommand(
      { actor: { kind: "human" }, tainted: false },
      ref,
      this.data.version,
      this.data.shape,
    );
  }
}
