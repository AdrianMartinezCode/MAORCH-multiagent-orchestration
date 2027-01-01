// The body of `POST /gate`: Claude Code's PreToolUse hook input.
import { z } from "zod";
import { DecideToolUseCommand } from "../../../../core/engine/decide-tool-use/decide-tool-use.command.ts";
import type { OpenTurn } from "../../../../core/engine/open-turn.ts";
import { wrongShape } from "../error.mapper.ts";

const EXPECTED = "expected a PreToolUse body with tool_name and tool_input";

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const schema = z.object({
  tool_name: z.string(),
  // The input itself, not a copy: it is audited and kept as sent.
  tool_input: z.custom<Record<string, unknown>>(isRecord),
  // Optional, and ignored when of another type.
  tool_use_id: z.string().catch(""),
  agent_id: z.string().optional().catch(undefined),
});

export class DecideToolUseRequest {
  private constructor(private readonly data: z.infer<typeof schema>) {}

  static parse(body: unknown): DecideToolUseRequest {
    const parsed = schema.safeParse(body);
    if (!parsed.success) throw wrongShape(EXPECTED);
    return new DecideToolUseRequest(parsed.data);
  }

  toCommand(turn: OpenTurn): DecideToolUseCommand {
    const { tool_name, tool_input, tool_use_id, agent_id } = this.data;
    return new DecideToolUseCommand(turn, {
      tool: tool_name,
      input: tool_input,
      id: tool_use_id,
      ...(agent_id !== undefined && { subagent: agent_id }),
    });
  }
}
