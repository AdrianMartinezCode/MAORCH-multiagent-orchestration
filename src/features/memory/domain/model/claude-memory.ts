// Which agents see the human's Claude Code notes (ADR 0151).
import type { AgentSpec } from "../../../../core/agent/domain/model/agent-spec.ts";

/** A spec with the key this feature sets. */
export type ClaudeMemorySpec = AgentSpec & { claudeMemory?: string };

/** Whether the agent has `claude_memory: read`; any other value is off. */
export const claudeMemory = (spec: AgentSpec): boolean =>
  (spec as ClaudeMemorySpec).claudeMemory === "read";
