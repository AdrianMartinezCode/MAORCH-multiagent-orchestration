// What an agent package imports (`agents/<id>/agent.ts`, `shared/`): typed
// identity for its default export, and the types of its tools and hooks
// (ADR 0082, 0084). The types live in core/agent/domain/model/agent-code.ts, which core
// reads; this file is the public path.
import type { AgentDefinition } from "../core/agent/domain/model/agent-code.ts";

export type {
  AgentCode,
  AgentDefinition,
  AgentTool,
  CodeTurn,
  ToolContext,
  TurnInfo,
  TurnReport,
} from "../core/agent/domain/model/agent-code.ts";

/** Typed identity: `export default defineAgent({ tools: [...] })`. */
export function defineAgent(def: AgentDefinition): AgentDefinition {
  return def;
}
