// The body of `POST /api/workflow-runs/:id/revise`.
import { z } from "zod";
import { wrongShape } from "../../../../../adapters/in/http/error.mapper.ts";
import { ReviseRunCommand } from "../../../commands/revise-run/revise-run.command.ts";
import type { RunRevision } from "../../../domain/model/run-request.ts";

const schema = z.object({
  graph: z.record(z.string(), z.unknown()).optional(),
  parameters: z.record(z.string(), z.unknown()).optional(),
  budget_usd: z.number().positive().optional(),
  reason: z.string().min(1).optional(),
});

const SHAPE =
  'expected JSON { "graph"?, "parameters"?, "budget_usd"?, "reason"? } with at least one of the first three';

export class ReviseRunRequest {
  private constructor(private readonly data: z.infer<typeof schema>) {}

  static parse(body: unknown): ReviseRunRequest {
    const parsed = schema.safeParse(body);
    if (!parsed.success) throw wrongShape(SHAPE);
    const { graph, parameters, budget_usd } = parsed.data;
    if ([graph, parameters, budget_usd].every((v) => v === undefined)) {
      throw wrongShape(SHAPE);
    }
    return new ReviseRunRequest(parsed.data);
  }

  toCommand(id: string): ReviseRunCommand {
    const { graph, parameters, budget_usd, reason } = this.data;
    return new ReviseRunCommand("human", id, {
      ...(graph && { graph }),
      ...(parameters && {
        parameters: parameters as NonNullable<RunRevision["parameters"]>,
      }),
      ...(budget_usd !== undefined && { budgetUsd: budget_usd }),
      reason: reason ?? "revised by the human",
    });
  }
}
