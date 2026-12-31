import type { AgentId, TeamId, TeamRole } from "../../../domain/types.ts";

export type AgentEntry = {
  id: AgentId;
  name: string;
  description?: string;
  /** Whether the agent lists this caller (or `*`) in `accepts_tasks_from`. */
  acceptsTasks: boolean;
  /** Where a task works when it names no folder (ADR 0073). */
  workspace?: string;
  /** Folders a task may name, or lie inside. */
  workspaces?: string[];
  /** The team it belongs to and its role there (ADR 0096). */
  team?: TeamId;
  teamRole?: TeamRole;
};
