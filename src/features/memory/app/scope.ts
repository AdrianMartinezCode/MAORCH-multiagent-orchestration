// Which project a turn's memory is for (ADR 0125): the same repo the turn
// works on, so the prompt and the tools always agree.
import type { AgentSpec } from "../../../core/agent/domain/model/agent-spec.ts";
import { workspaceOf } from "../../../core/task/domain/model/task-workspace.ts";
import type { Repositories } from "../../../ports/store/store.ts";

/** The repo of this turn's project notes, or null when it has none. */
export function projectOf(
  store: Pick<Repositories, "tasks">,
  spec: Pick<AgentSpec, "id" | "workspace">,
  thread: string,
): string | null {
  return workspaceOf(store.tasks.ofThread(thread), spec)?.repo ?? null;
}
