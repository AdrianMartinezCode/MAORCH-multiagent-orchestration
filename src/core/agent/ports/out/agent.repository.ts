import type { AgentId } from "../../domain/model/agent-id.ts";
import type { AgentSpec } from "../../domain/model/agent-spec.ts";
import type { AgentFolderReader } from "./agent-folder.reader.ts";

/**
 * The project's agents and its plugins' (ADR 0154), read fresh on every call so
 * an edit applies on the next turn.
 */
export interface AgentRepository {
  /** True when `id` is a plain name with an `agent.md` in `agents/`. */
  has(id: AgentId): boolean;
  /** The spec of one agent, or null when it does not load. */
  find(id: AgentId): AgentSpec | null;
  /**
   * Every agent spec that loads: core's, then each loaded plugin's, each sorted
   * by name. With `workspace`, a plugin's agents whose repo does not hold it are
   * left out (ADR 0164).
   */
  all(workspace?: string): AgentSpec[];
  /**
   * Every agent folder, broken ones included: core's, then each loaded
   * plugin's, each sorted by name. A plugin agent's reader has its `pluginId`.
   */
  folders(): AgentFolderReader[];
}
