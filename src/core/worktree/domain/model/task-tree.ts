// The tree of tasks the sweep's holds read as one.

import type { Task } from "../../../task/domain/model/task.ts";

/** Every task of the tree a task is in, read once per tree. */
export function taskTrees(
  chainOf: (id: string) => Task[],
  childrenOf: (id: string) => Task[],
) {
  const trees = new Map<string, Task[]>();
  return (task: Task): Task[] => {
    const root = chainOf(task.id).at(-1) ?? task;
    let tree = trees.get(root.id);
    if (!tree) {
      const seen = new Map([[root.id, root]]);
      // A Map's iteration also visits what is added while it runs.
      for (const id of seen.keys()) {
        for (const child of childrenOf(id)) seen.set(child.id, child);
      }
      tree = [...seen.values()];
      trees.set(root.id, tree);
    }
    return tree;
  };
}
