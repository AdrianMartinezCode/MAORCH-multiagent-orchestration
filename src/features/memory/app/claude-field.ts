import type { AgentSpec } from "../../../core/agent/domain/model/agent-spec.ts";
import type { Fact, FieldSpec } from "../../types.ts";
import { claudeMemory } from "../domain/model/claude-memory.ts";

export {
  type ClaudeMemorySpec,
  claudeMemory,
} from "../domain/model/claude-memory.ts";

/** `claude_memory: read` shows the human's Claude Code notes for the turn's project (ADR 0151). */
export const CLAUDE_MEMORY: FieldSpec = {
  key: "claude_memory",
  type: "string",
  specKey: "claudeMemory",
};

/** `claude_memory(Agent, read)` for an agent with the key set to `read`. */
export const claudeMemoryFacts = (spec: AgentSpec): Fact[] =>
  claudeMemory(spec)
    ? [{ name: "claude_memory", args: [spec.id, "read"] }]
    : [];
