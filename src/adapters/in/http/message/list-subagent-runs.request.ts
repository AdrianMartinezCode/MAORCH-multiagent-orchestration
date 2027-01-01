// The path and query string of `GET /api/threads/:id/subagents`.
import { z } from "zod";
import { ListSubagentRunsQuery } from "../../../../core/message/queries/list-subagent-runs/list-subagent-runs.query.ts";
import { wrongShape } from "../error.mapper.ts";

const schema = z.object({ agent: z.string().min(1), type: z.string().min(1) });

export class ListSubagentRunsRequest {
  private constructor(private readonly data: z.infer<typeof schema>) {}

  static parse(
    agent: string | undefined,
    type: string | undefined,
  ): ListSubagentRunsRequest {
    const parsed = schema.safeParse({ agent, type });
    if (!parsed.success) throw wrongShape("give agent and type");
    return new ListSubagentRunsRequest(parsed.data);
  }

  toQuery(thread: string): ListSubagentRunsQuery {
    const { agent, type } = this.data;
    return new ListSubagentRunsQuery(thread, agent, type);
  }
}
