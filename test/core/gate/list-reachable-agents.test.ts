import { describe, expect, it } from "vitest";
import { ListReachableAgentsUseCase } from "../../../src/core/gate/queries/list-reachable-agents/list-reachable-agents.use-case.ts";

describe("ListReachableAgentsUseCase", () => {
  it("gives the messages and tasks reach as the reader gives them", () => {
    const useCase = new ListReachableAgentsUseCase({
      messages: () => ({ boss: ["planner", "worker"], worker: [] }),
      tasks: () => ({ planner: ["worker"] }),
    });

    expect(useCase.execute()).toEqual({
      messages: { boss: ["planner", "worker"], worker: [] },
      tasks: { planner: ["worker"] },
    });
  });
});
