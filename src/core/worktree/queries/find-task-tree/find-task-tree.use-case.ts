import type { Task } from "../../../task/domain/model/task.ts";
import type { FindTaskChainPort } from "../../../task/ports/in/find-task-chain.port.ts";
import type { ListSubtasksPort } from "../../../task/ports/in/list-subtasks.port.ts";
import { FindTaskChainQuery } from "../../../task/queries/find-task-chain/find-task-chain.query.ts";
import { ListSubtasksQuery } from "../../../task/queries/list-subtasks/list-subtasks.query.ts";
import type { TaskTreeOf } from "../../domain/model/task-tree.ts";
import type { FindTaskTreePort } from "../../ports/in/find-task-tree.port.ts";
import type { FindTaskTreeQuery } from "./find-task-tree.query.ts";

export class FindTaskTreeUseCase implements FindTaskTreePort {
  constructor(
    private readonly findTaskChain: FindTaskChainPort,
    private readonly listSubtasks: ListSubtasksPort,
  ) {}

  execute(_query: FindTaskTreeQuery): TaskTreeOf {
    const trees = new Map<string, Task[]>();
    return (task) => {
      const root =
        this.findTaskChain.execute(new FindTaskChainQuery(task.id)).at(-1) ??
        task;
      let tree = trees.get(root.id);
      if (!tree) {
        const seen = new Map([[root.id, root]]);
        // A Map's iteration also visits what is added while it runs.
        for (const id of seen.keys()) {
          const children = this.listSubtasks.execute(new ListSubtasksQuery(id));
          for (const child of children) seen.set(child.id, child);
        }
        tree = [...seen.values()];
        trees.set(root.id, tree);
      }
      return tree;
    };
  }
}
