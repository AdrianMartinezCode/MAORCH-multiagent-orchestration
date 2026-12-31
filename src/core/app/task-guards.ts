// What the delegation guards (ADR 0067) need from the store, computed before
// a decision: the parent chain, open tasks and budget left. Prolog decides.
import type { Definitions } from "../../ports/definitions.ts";
import type { TaskFacts } from "../../ports/gate.ts";
import type { Repositories } from "../../ports/store/store.ts";
import type { Workspace } from "../../ports/workspace.ts";
import type { Caller } from "../domain/caller.ts";
import type { Action, AgentSpec } from "../domain/types.ts";
import { Task } from "../task/domain/model/task.ts";
import { budgetLeft } from "../task/domain/model/task-budget.ts";

/** Facts for a `create_task` by `caller`, acting from `thread` (none for outside callers). */
export function taskFacts(
  store: Pick<Repositories, "tasks">,
  caller: Caller,
  thread?: string,
): TaskFacts {
  const parentId = thread === undefined ? null : Task.idOf(thread);
  const chain = parentId ? store.tasks.chain(parentId) : [];
  const parent = chain[0];
  const left = parent && budgetLeft(parent, store.tasks.children(parent.id));
  return {
    depth: chain.length,
    chainAgents: [...new Set(chain.flatMap((t) => [t.agent, t.requestedBy]))],
    openTasks: store.tasks.openCount(caller),
    ...(left !== undefined && { budgetLeft: left }),
    ...(parent?.workspace && { workspace: parent.workspace }),
  };
}

/**
 * The workspace an agent acts in (ADR 0164): its current task's, or the
 * agent's default workspace when the task names none. A turn outside any
 * task has none.
 */
export function actingWorkspace(
  store: Pick<Repositories, "tasks">,
  thread: string,
  spec: Pick<AgentSpec, "workspace">,
): string | undefined {
  const task = store.tasks.ofThread(thread);
  if (!task) return undefined;
  return task.workspace ?? spec.workspace;
}

/**
 * What a task recorded about plugins (ADR 0161): the checkouts an approved
 * `land_plugin` landed and the plugins `register_plugin` added. Empty lists
 * are left out.
 */
export function pluginMarks(
  store: Pick<Repositories, "tasks">,
  taskId: string,
): Pick<TaskFacts, "landedCheckouts" | "registeredPlugins"> {
  const landed = store.tasks
    .eventsOfType(taskId, "plugin.landed")
    .map((e) => String(e.data.checkout));
  const registered = store.tasks
    .eventsOfType(taskId, "plugin.registered")
    .map((e) => String(e.data.plugin));
  return {
    ...(landed.length > 0 && { landedCheckouts: landed }),
    ...(registered.length > 0 && { registeredPlugins: registered }),
  };
}

/** The spec of another agent in the same folder, or null if it does not load. */
export function siblingSpec(defs: Definitions, id: string): AgentSpec | null {
  return defs.spec(id);
}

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
  const target = siblingSpec(defs, action.agent);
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
