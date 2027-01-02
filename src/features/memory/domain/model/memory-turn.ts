import type { AgentSpec } from "../../../../core/agent/domain/model/agent-spec.ts";
import type { Task } from "../../../../core/task/domain/model/task.ts";
import { workspaceOf } from "../../../../core/task/domain/model/task-workspace.ts";
import { memoryDir } from "./topic-name.ts";

/** What of a turn says which memory it reads and writes. */
export type MemoryTurn = {
  agent: Pick<AgentSpec, "id" | "workspace">;
  /** The trigger's thread: it decides the project. */
  thread: string;
  memoryRoot: string;
};

/** Where a turn's notes are: its agent's folder and the repo of its project. */
export function notesPlace(turn: MemoryTurn, task: Task | null) {
  return {
    agentMem: memoryDir(turn.memoryRoot, turn.agent.id),
    repo: workspaceOf(task, turn.agent)?.repo ?? null,
  };
}
