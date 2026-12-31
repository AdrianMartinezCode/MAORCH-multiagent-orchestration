import { describe, expect, it } from "vitest";
import { FindTaskChainQuery } from "../../../src/core/task/queries/find-task-chain/find-task-chain.query.ts";
import { FindTaskChainUseCase } from "../../../src/core/task/queries/find-task-chain/find-task-chain.use-case.ts";
import { aTask } from "../fakes/a-task.ts";
import { InMemoryTaskRepository } from "../fakes/in-memory-task.repository.ts";

describe("FindTaskChain", () => {
  it("returns the task and then its parents, empty for an unknown id", () => {
    const tasks = new InMemoryTaskRepository();
    tasks.seed(aTask({ id: "t_1" }));
    tasks.seed(aTask({ id: "t_2", parentTaskId: "t_1" }));
    const find = new FindTaskChainUseCase(tasks);
    const chain = find.execute(new FindTaskChainQuery("t_2"));
    expect(chain.map((t) => t.id)).toEqual(["t_2", "t_1"]);
    expect(find.execute(new FindTaskChainQuery("t_9"))).toEqual([]);
  });
});
