// The repo a turn works on: its task's folder (ADR 0073), else the agent's
// default workspace (ADR 0024, 0051). The task is the turn's thread's, or null.
import type { AgentSpec } from "../../../agent/domain/model/agent-spec.ts";
import type { Task } from "./task.ts";

/**
 * The workspace an agent acts in (ADR 0164): its current task's, or the
 * agent's default workspace when the task names none. A turn outside any
 * task has none.
 */
export function actingWorkspace(
  task: Task | null,
  spec: Pick<AgentSpec, "workspace">,
): string | undefined {
  if (!task) return undefined;
  return task.workspace ?? spec.workspace;
}

/**
 * The repo a turn of `spec` works on, or null when it has none. Used by the
 * Claude runner to pick the worktree and by memory to name the project.
 */
export function workspaceOf(
  task: Task | null,
  spec: Pick<AgentSpec, "id" | "workspace">,
): { repo: string; ownWorktree: boolean } | null {
  if (task?.workspace && task.agent === spec.id) {
    return { repo: task.workspace, ownWorktree: true };
  }
  return spec.workspace ? { repo: spec.workspace, ownWorktree: false } : null;
}
