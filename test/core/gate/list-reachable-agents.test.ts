import { describe, expect, it, vi } from "vitest";
import { ListReachableAgentsQuery } from "../../../src/core/gate/queries/list-reachable-agents/list-reachable-agents.query.ts";
import { ListReachableAgentsUseCase } from "../../../src/core/gate/queries/list-reachable-agents/list-reachable-agents.use-case.ts";

describe("ListReachableAgentsUseCase", () => {
  it("gives the messages and tasks reach as the reader gives them", () => {
    const useCase = new ListReachableAgentsUseCase({
      messages: () => ({ boss: ["planner", "worker"], worker: [] }),
      tasks: () => ({ planner: ["worker"] }),
    });

    expect(useCase.execute(new ListReachableAgentsQuery())).toEqual({
      messages: { boss: ["planner", "worker"], worker: [] },
      tasks: { planner: ["worker"] },
    });
  });

  it("gives only the messages reach, without reading tasks, when asked for messages", () => {
    const tasks = vi.fn(() => ({ planner: ["worker"] }));
    const reader = {
      messages: () => ({ boss: ["planner", "worker"], worker: [] }),
      tasks,
    };

    expect(
      new ListReachableAgentsUseCase(reader).execute(
        new ListReachableAgentsQuery("messages"),
      ),
    ).toEqual({
      messages: { boss: ["planner", "worker"], worker: [] },
      tasks: {},
    });
    expect(tasks).not.toHaveBeenCalled();
  });
});
