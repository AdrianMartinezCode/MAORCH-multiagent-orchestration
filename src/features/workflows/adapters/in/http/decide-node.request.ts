// The body of `POST /api/workflow-runs/:id/decide`.
import { z } from "zod";
import { wrongShape } from "../../../../../adapters/in/http/error.mapper.ts";
import { DecideNodeCommand } from "../../../commands/decide-node/decide-node.command.ts";
import type { StepDecision } from "../../../domain/model/engine-decide.ts";

const schema = z.object({
  node: z.string().min(1),
  item: z.number().int().positive().optional(),
  decision: z.enum(["take", "again", "skip", "end", "fail"]),
  on: z.string().min(1).optional(),
  outputs: z.record(z.string(), z.unknown()).optional(),
});

const SHAPE =
  'expected JSON { "node", "item"?, "decision": take|again|skip|end|fail, "on" with take, "outputs"? with take }';

export class DecideNodeRequest {
  private constructor(private readonly data: z.infer<typeof schema>) {}

  static parse(body: unknown): DecideNodeRequest {
    const parsed = schema.safeParse(body);
    if (!parsed.success) throw wrongShape(SHAPE);
    const { decision, on, outputs } = parsed.data;
    const take = decision === "take";
    if (take !== (on !== undefined) || (!take && outputs !== undefined)) {
      throw wrongShape(SHAPE);
    }
    return new DecideNodeRequest(parsed.data);
  }

  toCommand(id: string): DecideNodeCommand {
    const { node, item, decision, on, outputs } = this.data;
    return new DecideNodeCommand(
      "human",
      id,
      node,
      {
        kind: decision,
        ...(on !== undefined && { on }),
        ...(outputs !== undefined && { outputs }),
      } as StepDecision,
      // The human's own word is the approval that a step may need.
      { ...(item !== undefined && { item }), approved: true },
    );
  }
}
