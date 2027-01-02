// The body of `POST /api/workflow-shapes/defaults`.
import { z } from "zod";
import { wrongShape } from "../../../../../adapters/in/http/error.mapper.ts";
import { SwitchDefaultShapesCommand } from "../../../commands/switch-default-shapes/switch-default-shapes.command.ts";

const schema = z.object({ on: z.boolean(), name: z.string().optional() });

export class SwitchDefaultShapesRequest {
  private constructor(private readonly data: z.infer<typeof schema>) {}

  static parse(body: unknown): SwitchDefaultShapesRequest {
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      throw wrongShape('expected JSON { "on": boolean, "name"?: string }');
    }
    return new SwitchDefaultShapesRequest(parsed.data);
  }

  toCommand(): SwitchDefaultShapesCommand {
    return new SwitchDefaultShapesCommand(
      { kind: "human" },
      this.data.name ?? null,
      this.data.on,
    );
  }
}
