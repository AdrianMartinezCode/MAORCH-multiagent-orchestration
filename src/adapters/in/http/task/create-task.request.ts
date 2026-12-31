// The body of `POST /api/tasks`.
import { z } from "zod";
import type { Caller } from "../../../../core/domain/caller.ts";
import { CreateTaskCommand } from "../../../../core/task/commands/create-task/create-task.command.ts";
import { wrongShape } from "../error.mapper.ts";

const schema = z.object({
  agent: z.string(),
  input: z.string(),
  workspace: z.string().optional(),
});

export class CreateTaskRequest {
  private constructor(private readonly data: z.infer<typeof schema>) {}

  static parse(body: unknown): CreateTaskRequest {
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      throw wrongShape(
        'expected JSON { "agent": string, "input": string, "workspace"?: string }',
      );
    }
    return new CreateTaskRequest(parsed.data);
  }

  toCommand(caller: Caller): CreateTaskCommand {
    const { agent, input, workspace } = this.data;
    // The page's calls come in over the HTTP API (ADR 0128). An empty
    // workspace counts as none.
    return new CreateTaskCommand(
      caller,
      agent,
      input,
      "http",
      workspace || undefined,
    );
  }
}
