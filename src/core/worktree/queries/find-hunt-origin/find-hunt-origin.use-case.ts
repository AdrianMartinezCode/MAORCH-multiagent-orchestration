import type { ListThreadMessagesPort } from "../../../message/ports/in/list-thread-messages.port.ts";
import { ListThreadMessagesQuery } from "../../../message/queries/list-thread-messages/list-thread-messages.query.ts";
import { Task } from "../../../task/domain/model/task.ts";
import type { TaskPlace } from "../../../task/domain/model/task-place.ts";
import type { FindThreadTaskPort } from "../../../task/ports/in/find-thread-task.port.ts";
import { FindThreadTaskQuery } from "../../../task/queries/find-thread-task/find-thread-task.query.ts";
import { fromBugHunt, ofHuntRun } from "../../domain/model/push-scan.ts";
import type { HuntOriginOf } from "../../domain/model/worktree-hold.ts";
import type { FindHuntOriginPort } from "../../ports/in/find-hunt-origin.port.ts";
import type { FindTaskTreePort } from "../../ports/in/find-task-tree.port.ts";
import { FindTaskTreeQuery } from "../find-task-tree/find-task-tree.query.ts";
import type { FindHuntOriginQuery } from "./find-hunt-origin.query.ts";

export class FindHuntOriginUseCase implements FindHuntOriginPort {
  constructor(
    private readonly findThreadTask: FindThreadTaskPort,
    private readonly findTaskTree: FindTaskTreePort,
    private readonly listThreadMessages: ListThreadMessagesPort,
    private readonly places: {
      placesOf(tasks: readonly string[]): ReadonlyMap<string, TaskPlace>;
    },
  ) {}

  execute(_query: FindHuntOriginQuery): HuntOriginOf {
    const treeOf = this.findTaskTree.execute(new FindTaskTreeQuery());
    return ({ agent, thread }) => {
      const found = "its work is a bug hunt's";
      if (fromBugHunt({ agent, text: "" })) return found;
      if (Task.idOf(thread)) {
        const task = this.findThreadTask.execute(
          new FindThreadTaskQuery(thread),
        );
        if (!task) return "its task is unknown, so it may be a bug hunt's";
        const tree = treeOf(task);
        const places = this.places.placesOf(tree.map((t) => t.id));
        const hunt =
          [...places.values()].some(ofHuntRun) ||
          // The text only adds: whatever it names is still held back.
          tree.some((t) =>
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
