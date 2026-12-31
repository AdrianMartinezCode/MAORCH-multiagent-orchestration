import { describe, expect, it } from "vitest";
import { FindDelegationFactsQuery } from "../../../src/core/task/queries/find-delegation-facts/find-delegation-facts.query.ts";
import { FindDelegationFactsUseCase } from "../../../src/core/task/queries/find-delegation-facts/find-delegation-facts.use-case.ts";
import { setup } from "./fakes.ts";

describe("FindDelegationFactsUseCase", () => {
  it("reads the chain, open tasks and workspace from the caller's thread", () => {
    const s = setup();
    const parent = s.task("t_1", "working", { workspace: "/w" });
    const useCase = new FindDelegationFactsUseCase({
      ...s.tasks,
      openCount: () => 2,
    });
    expect(
      useCase.execute(
        new FindDelegationFactsQuery("worker" as any, parent.thread),
      ),
    ).toMatchObject({
      depth: 1,
      chainAgents: ["worker", "boss"],
      openTasks: 2,
      workspace: "/w",
    });
    expect(
      useCase.execute(new FindDelegationFactsQuery("boss" as any)),
    ).toEqual({ depth: 0, chainAgents: [], openTasks: 2 });
  });
});
