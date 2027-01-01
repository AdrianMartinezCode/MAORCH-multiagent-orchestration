import type { ListThreadMessagesPort } from "../../../message/ports/in/list-thread-messages.port.ts";
import { ListThreadMessagesQuery } from "../../../message/queries/list-thread-messages/list-thread-messages.query.ts";
import type { FindThreadTaskPort } from "../../../task/ports/in/find-thread-task.port.ts";
import type { ListRecentTasksPort } from "../../../task/ports/in/list-recent-tasks.port.ts";
import { FindThreadTaskQuery } from "../../../task/queries/find-thread-task/find-thread-task.query.ts";
import { ListRecentTasksQuery } from "../../../task/queries/list-recent-tasks/list-recent-tasks.query.ts";
import {
  type HoldOf,
  threadHold,
  treeHold,
} from "../../domain/model/worktree-hold.ts";
import type { FindTaskTreePort } from "../../ports/in/find-task-tree.port.ts";
import type { FindWorktreeHoldPort } from "../../ports/in/find-worktree-hold.port.ts";
import { FindTaskTreeQuery } from "../find-task-tree/find-task-tree.query.ts";
import type { FindWorktreeHoldQuery } from "./find-worktree-hold.query.ts";

export class FindWorktreeHoldUseCase implements FindWorktreeHoldPort {
  constructor(
    private readonly listRecentTasks: ListRecentTasksPort,
    private readonly findThreadTask: FindThreadTaskPort,
    private readonly findTaskTree: FindTaskTreePort,
    private readonly listThreadMessages: ListThreadMessagesPort,
  ) {}

  execute({ now }: FindWorktreeHoldQuery): HoldOf {
    // No finished task: only those still open.
    const open = this.listRecentTasks.execute(new ListRecentTasksQuery(0));
    const treeOf = this.findTaskTree.execute(new FindTaskTreeQuery());

    return (name, lastWrite) => {
      const task = this.findThreadTask.execute(
        new FindThreadTaskQuery(name.thread),
      );
      const tree = task ? treeOf(task) : [];
      const held = treeHold(tree);
      if (held) return held;
      const messages = this.listThreadMessages.execute(
        new ListThreadMessagesQuery(name.thread),
      );
      return threadHold({
        name,
        lastWrite,
        now,
        task,
        tree,
        messages,
        open,
      });
    };
  }
}
