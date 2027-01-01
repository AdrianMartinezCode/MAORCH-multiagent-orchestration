import type { ListThreadMessagesPort } from "../../../message/ports/in/list-thread-messages.port.ts";
import { ListThreadMessagesQuery } from "../../../message/queries/list-thread-messages/list-thread-messages.query.ts";
import { isEvalCaller } from "../../../shared/caller.ts";
import { FINAL_STATES } from "../../../task/domain/model/task-state.ts";
import type { FindTaskChainPort } from "../../../task/ports/in/find-task-chain.port.ts";
import type { FindThreadTaskPort } from "../../../task/ports/in/find-thread-task.port.ts";
import type { ListRecentTasksPort } from "../../../task/ports/in/list-recent-tasks.port.ts";
import type { ListSubtasksPort } from "../../../task/ports/in/list-subtasks.port.ts";
import { FindTaskChainQuery } from "../../../task/queries/find-task-chain/find-task-chain.query.ts";
import { FindThreadTaskQuery } from "../../../task/queries/find-thread-task/find-thread-task.query.ts";
import { ListRecentTasksQuery } from "../../../task/queries/list-recent-tasks/list-recent-tasks.query.ts";
import { ListSubtasksQuery } from "../../../task/queries/list-subtasks/list-subtasks.query.ts";
import { taskTrees } from "../../domain/model/task-tree.ts";
import type { HoldOf } from "../../domain/model/worktree-hold.ts";
import type { FindWorktreeHoldPort } from "../../ports/in/find-worktree-hold.port.ts";
import type { FindWorktreeHoldQuery } from "./find-worktree-hold.query.ts";

const DAY_MS = 86_400_000;
const KNOWN_GRACE_DAYS = 3;
const UNKNOWN_GRACE_DAYS = 14;

export class FindWorktreeHoldUseCase implements FindWorktreeHoldPort {
  constructor(
    private readonly listRecentTasks: ListRecentTasksPort,
    private readonly findThreadTask: FindThreadTaskPort,
    private readonly findTaskChain: FindTaskChainPort,
    private readonly listSubtasks: ListSubtasksPort,
    private readonly listThreadMessages: ListThreadMessagesPort,
  ) {}

  execute({ now }: FindWorktreeHoldQuery): HoldOf {
    // No finished task: only those still open.
    const open = this.listRecentTasks.execute(new ListRecentTasksQuery(0));
    const treeOf = taskTrees(
      (id) => this.findTaskChain.execute(new FindTaskChainQuery(id)),
      (id) => this.listSubtasks.execute(new ListSubtasksQuery(id)),
    );

    return (name, lastWrite) => {
      const task = this.findThreadTask.execute(
        new FindThreadTaskQuery(name.thread),
      );
      const tree = task ? treeOf(task) : [];
      const evals = tree.find((t) => isEvalCaller(t.requestedBy));
      if (evals) return `its task tree was started by ${evals.requestedBy}`;
      const busy = tree.find((t) => !FINAL_STATES.includes(t.state));
      if (busy) return `task ${busy.id} in its tree is ${busy.state}`;
      const messages = this.listThreadMessages.execute(
        new ListThreadMessagesQuery(name.thread),
      );
      const waiting = messages.find(
        (m) => m.status === "queued" || m.status === "claimed",
      );
      if (waiting) return `a message in its thread is ${waiting.status}`;
      // Not as part of a longer name; the branch name ends with the folder's.
      const folder = name.folder.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const named = new RegExp(`(?<![\\w-])${folder}(?![\\w-])`);
      const naming = open.find((t) =>
        named.test(`${t.input}\n${t.workspace ?? ""}`),
      );
      if (naming) return `open task ${naming.id} names ${name.folder}`;
      // The last write counts for a known task too: a restored branch is new.
      const changed = Math.max(
        lastWrite,
        ...(task
          ? tree.map((t) => Date.parse(t.updatedAt))
          : messages.map((m) => Date.parse(m.createdAt))),
      );
      const days = task ? KNOWN_GRACE_DAYS : UNKNOWN_GRACE_DAYS;
      if (now - changed >= days * DAY_MS) return null;
      if (!task) {
        return `its task is unknown to this database and it changed less than ${days} days ago`;
      }
      return changed > lastWrite
        ? `its task tree changed less than ${days} days ago`
        : `its branch or folder was written less than ${days} days ago`;
    };
  }
}
