// What the engine of workflow runs takes from the core, besides what the other
// features already get: a thread's state, who decides approvals, and the answer
// to an owner's `create_task`.
import { CheckTaskCreationUseCase } from "../core/engine/check-task-creation/check-task-creation.use-case.ts";
import type { TaskCheckContext } from "../core/engine/task-tools/prepare-task.ts";
import type { ActionPolicy } from "../core/gate/ports/out/action.policy.ts";
import type { AuditLog } from "../core/gate/ports/out/audit.log.ts";
import type { ReachReader } from "../core/gate/ports/out/reach.reader.ts";
import { CheckAgentFolderUseCase } from "../core/gate/queries/check-agent-folder/check-agent-folder.use-case.ts";
import type { ThreadReader } from "../core/message/ports/out/thread.reader.ts";
import type { TurnReader } from "../core/turn/ports/out/turn.reader.ts";
import type { RunModuleDeps } from "../features/workflows/run.module.ts";

export type RunEnginePorts = Pick<
  RunModuleDeps,
  | "checkTaskCreation"
  | "resolveTaskWorkspace"
  | "checkAgentFolder"
  | "checkThreadQuiet"
  | "checkThreadEnded"
  | "checkApprovalGrant"
  | "getThreadContext"
  | "threads"
  | "turns"
  | "askQuestions"
  | "findQuestion"
  | "withdrawQuestion"
  | "findQuietQuestion"
  | "withdrawTaskQuestion"
>;

export function runEngineModule({
  tasks,
  agents,
  checkApprovalGrant,
  store,
  gate,
  reach,
}: {
  tasks: TaskCheckContext["tasks"] &
    Pick<
      RunModuleDeps,
      | "checkThreadQuiet"
      | "checkThreadEnded"
      | "getThreadContext"
      | "askQuestions"
      | "findQuestion"
      | "withdrawQuestion"
      | "findQuietQuestion"
      | "withdrawTaskQuestion"
    >;
  agents: ConstructorParameters<typeof CheckTaskCreationUseCase>[0];
  checkApprovalGrant: RunModuleDeps["checkApprovalGrant"];
  store: Pick<ThreadReader, "threadMessages"> &
    Pick<AuditLog, "audit"> & { turnReader: Pick<TurnReader, "lastAnswer"> };
  gate: ActionPolicy;
  reach: Pick<ReachReader, "mayWorkIn">;
}): RunEnginePorts {
  const { checkThreadQuiet, checkThreadEnded, getThreadContext } = tasks;
  return {
    checkTaskCreation: new CheckTaskCreationUseCase(
      agents,
      tasks,
      store,
      getThreadContext,
      gate,
      store,
    ),
    resolveTaskWorkspace: tasks.resolveTaskWorkspace,
    checkAgentFolder: new CheckAgentFolderUseCase(reach),
    checkThreadQuiet,
    checkThreadEnded,
    checkApprovalGrant,
    getThreadContext,
    threads: store,
    turns: store.turnReader,
    askQuestions: tasks.askQuestions,
    findQuestion: tasks.findQuestion,
    withdrawQuestion: tasks.withdrawQuestion,
    findQuietQuestion: tasks.findQuietQuestion,
    withdrawTaskQuestion: tasks.withdrawTaskQuestion,
  };
}
