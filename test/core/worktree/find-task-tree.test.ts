import { expect, it } from "vitest";
import { Task } from "../../../src/core/task/domain/model/task.ts";
import type { FindTaskChainPort } from "../../../src/core/task/ports/in/find-task-chain.port.ts";
import type { ListSubtasksPort } from "../../../src/core/task/ports/in/list-subtasks.port.ts";
import { FindTaskTreeQuery } from "../../../src/core/worktree/queries/find-task-tree/find-task-tree.query.ts";
import { FindTaskTreeUseCase } from "../../../src/core/worktree/queries/find-task-tree/find-task-tree.use-case.ts";

const task = (id: string, parentTaskId?: string): Task =>
  Task.create(
    {
      id,
      agent: "coder",
      requestedBy: "human",
      input: "work",
      ...(parentTaskId !== undefined && { parentTaskId }),
    },
    "2027-01-01T00:00:00.000Z",
  );

const root = task("t_root");
const child = task("t_child", "t_root");
const sibling = task("t_sibling", "t_root");
const leaf = task("t_leaf", "t_child");

/** The use case over `tasks`, read when asked; `listed` is each id listed. */
const over = (tasks: Task[]) => {
  const listed: string[] = [];
  const findTaskChain: FindTaskChainPort = {
    execute: ({ id }) => {
      const chain: Task[] = [];
      let next = tasks.find((t) => t.id === id);
      while (next) {
        chain.push(next);
        const { parentTaskId } = next;
        next = tasks.find((t) => t.id === parentTaskId);
      }
      return chain;
    },
  };
  const listSubtasks: ListSubtasksPort = {
    execute: ({ taskId }) => {
      listed.push(taskId);
      return tasks.filter((t) => t.parentTaskId === taskId);
    },
  };
  const useCase = new FindTaskTreeUseCase(findTaskChain, listSubtasks);
  return { useCase, listed };
};

const ids = (tasks: Task[]) => tasks.map((t) => t.id).sort();

it("gives every task of the tree when asked for a leaf task", () => {
  const { useCase } = over([root, child, sibling, leaf]);
  const treeOf = useCase.execute(new FindTaskTreeQuery());
  expect(ids(treeOf(leaf))).toEqual(ids([root, child, sibling, leaf]));
});

it("takes the task itself as the root when the chain is empty", () => {
  // `root` is not among the stored tasks, so its chain is empty.
  const { useCase } = over([child, leaf]);
  const treeOf = useCase.execute(new FindTaskTreeQuery());
  expect(ids(treeOf(root))).toEqual(ids([root, child, leaf]));
});

it("walks a tree once when one execute is asked for several of its tasks", () => {
  const { useCase, listed } = over([root, child, sibling, leaf]);
  const treeOf = useCase.execute(new FindTaskTreeQuery());
  for (const asked of [leaf, sibling, root, child]) treeOf(asked);
  expect(listed.sort()).toEqual(ids([root, child, sibling, leaf]));
});

it("reads the tree again on a second execute", () => {
  const tasks = [root, child];
  const { useCase } = over(tasks);
  useCase.execute(new FindTaskTreeQuery())(child);
  tasks.push(sibling);
  const treeOf = useCase.execute(new FindTaskTreeQuery());
  expect(ids(treeOf(child))).toEqual(ids([root, child, sibling]));
});
