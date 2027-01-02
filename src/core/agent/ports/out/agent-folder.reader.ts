import type { LoadedAgent } from "../../domain/model/agent-code.ts";
import type { AgentFolder } from "../../domain/model/agent-folder.ts";
import type { AgentSpec } from "../../domain/model/agent-spec.ts";

/**
 * Reads one agent's folder. Nothing is cached: `load()` reads the files every
 * time, so edits apply on the next turn without a watcher or a restart.
 */
export interface AgentFolderReader extends AgentFolder {
  /** The plugin the agent is in; unset for core's agents. */
  readonly pluginId?: string | undefined;
  /**
   * The plugin agents a core agent's turn in `workspace` may see (ADR 0164),
   * or null; unset when the agent has no plugin registry to ask.
   */
  readonly pluginAgentsOf?: (
    workspace: string,
  ) => { id: string; description: string }[] | null;
  /** Reads `agent.md`, `SOUL.md`, `user/USER.md` and the role memory now. Throws `AgentConfigError` on a bad file. */
  load(): AgentSpec;
  /**
   * `load()` plus `agent.ts` (ADR 0082, 0084), also read fresh. Throws
   * `AgentConfigError` on a bad `agent.md` or `agent.ts`.
   */
  loadWithCode(): Promise<LoadedAgent>;
}
