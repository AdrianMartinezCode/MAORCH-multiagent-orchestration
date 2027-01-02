// The body of `POST /api/tasks`.
import { z } from "zod";
import type { Caller } from "../../../../core/shared/caller.ts";
import { CreateTaskCommand } from "../../../../core/task/commands/create-task/create-task.command.ts";
import { wrongShape } from "../error.mapper.ts";

const schema = z.object({
  agent: z.string(),
  input: z.string(),
  workspace: z.string().optional(),
  budget_usd: z.number().optional(),
});

export class CreateTaskRequest {
  private constructor(private readonly data: z.infer<typeof schema>) {}

  static parse(body: unknown): CreateTaskRequest {
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      // The shape's text is the old one; only a bad budget is told apart.
      throw wrongShape(
        parsed.error.issues.every((i) => i.path[0] === "budget_usd")
          ? "budget_usd must be a positive number"
          : 'expected JSON { "agent": string, "input": string, "workspace"?: string }',
      );
    }
    return new CreateTaskRequest(parsed.data);
  }

  toCommand(caller: Caller): CreateTaskCommand {
    const { agent, input, workspace, budget_usd } = this.data;
    return new CreateTaskCommand(
      caller,
      agent,
      input,
      // An empty workspace counts as none.
      workspace || undefined,
      undefined,
      undefined,
      budget_usd,
    );
  }
}
