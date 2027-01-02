// The body of `POST /api/workflow-shapes`.
import { z } from "zod";
import { wrongShape } from "../../../../../adapters/in/http/error.mapper.ts";
import { DefineShapeCommand } from "../../../commands/define-shape/define-shape.command.ts";
import type { ShapeScope } from "../../../domain/model/shape.ts";

// The shape and the scope's form are the use case's to check.
const schema = z.object({
  shape: z.unknown().optional(),
  scope: z.string().optional(),
});

export class DefineShapeRequest {
  private constructor(private readonly data: z.infer<typeof schema>) {}

  static parse(body: unknown): DefineShapeRequest {
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      throw wrongShape('expected JSON { "shape": {…}, "scope"?: string }');
    }
    return new DefineShapeRequest(parsed.data);
  }

  toCommand(): DefineShapeCommand {
    return new DefineShapeCommand(
      { actor: { kind: "human" }, tainted: false },
      this.data.shape,
      "persistent",
      (this.data.scope as ShapeScope | undefined) ?? "global",
    );
  }
}
