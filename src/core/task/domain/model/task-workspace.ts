// The repo a turn works on: its task's folder (ADR 0073), else the agent's
// default workspace (ADR 0024, 0051). The task is the turn's thread's, or null.
import type { Definitions } from "../../../../ports/definitions.ts";
import type { Workspace } from "../../../../ports/workspace.ts";
import type { Action, AgentSpec } from "../../../domain/types.ts";
import type { Task } from "./task.ts";

type CreateTask = Extract<Action, { kind: "create_task" }>;

/**
 * The `create_task` with its workspace normalised to a repo's top (ADR 0073),
 * or why it cannot be. An agent that does not load is left to the gate.
 */
export function withTaskWorkspace(
  workspace: Workspace,
  defs: Definitions,
  action: CreateTask,
): { action: CreateTask } | { error: string } {
  const target = defs.spec(action.agent);
  if (!target) return { action };
  const ws = workspace.taskWorkspace(
    defs.root.repoDir,
    target,
    action.workspace,
  );
  if ("error" in ws) return ws;
  const { workspace: _, ...rest } = action;
  return { action: { ...rest, ...ws } };
}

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
