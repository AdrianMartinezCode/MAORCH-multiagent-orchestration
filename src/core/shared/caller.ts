import type { AgentId } from "../agent/domain/model/agent-id.ts";

/** Who asked: an agent, the human, or an outside session `external:<name>`. */
export type Caller = AgentId | "human" | `external:${string}`;
