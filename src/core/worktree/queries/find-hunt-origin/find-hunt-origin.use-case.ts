import type { ListThreadMessagesPort } from "../../../message/ports/in/list-thread-messages.port.ts";
import { ListThreadMessagesQuery } from "../../../message/queries/list-thread-messages/list-thread-messages.query.ts";
import { Task } from "../../../task/domain/model/task.ts";
import type { FindTaskChainPort } from "../../../task/ports/in/find-task-chain.port.ts";
import type { FindThreadTaskPort } from "../../../task/ports/in/find-thread-task.port.ts";
import type { ListSubtasksPort } from "../../../task/ports/in/list-subtasks.port.ts";
import { FindTaskChainQuery } from "../../../task/queries/find-task-chain/find-task-chain.query.ts";
import { FindThreadTaskQuery } from "../../../task/queries/find-thread-task/find-thread-task.query.ts";
import { ListSubtasksQuery } from "../../../task/queries/list-subtasks/list-subtasks.query.ts";
import { fromBugHunt } from "../../domain/model/push-scan.ts";
import { taskTrees } from "../../domain/model/task-tree.ts";
import type { HuntOriginOf } from "../../domain/model/worktree-hold.ts";
import type { FindHuntOriginPort } from "../../ports/in/find-hunt-origin.port.ts";
import type { FindHuntOriginQuery } from "./find-hunt-origin.query.ts";

export class FindHuntOriginUseCase implements FindHuntOriginPort {
  constructor(
    private readonly findThreadTask: FindThreadTaskPort,
    private readonly findTaskChain: FindTaskChainPort,
    private readonly listSubtasks: ListSubtasksPort,
    private readonly listThreadMessages: ListThreadMessagesPort,
  ) {}

  execute(_query: FindHuntOriginQuery): HuntOriginOf {
    const treeOf = taskTrees(
      (id) => this.findTaskChain.execute(new FindTaskChainQuery(id)),
      (id) => this.listSubtasks.execute(new ListSubtasksQuery(id)),
    );
    return ({ agent, thread }) => {
      const found = "its work is a bug hunt's";
      if (fromBugHunt({ agent, text: "" })) return found;
      if (Task.idOf(thread)) {
        const task = this.findThreadTask.execute(
          new FindThreadTaskQuery(thread),
        );
        if (!task) return "its task is unknown, so it may be a bug hunt's";
        const hunt = treeOf(task).some((t) =>
          fromBugHunt({
            agent: t.agent,
            team: t.team,
            requestedBy: t.requestedBy,
            text: t.input,
          }),
        );
        return hunt ? found : null;
      }
      const messages = this.listThreadMessages.execute(
        new ListThreadMessagesQuery(thread),
      );
      if (messages.length === 0) {
        return "its thread is unknown, so it may be a bug hunt's";
      }
      const hunt = messages.some((m) =>
        fromBugHunt({ agent: m.from, team: m.team, text: m.body }),
      );
      return hunt ? found : null;
    };
  }
}
