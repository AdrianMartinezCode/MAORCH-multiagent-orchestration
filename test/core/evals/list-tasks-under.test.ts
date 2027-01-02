import { describe, expect, it } from "vitest";
import { ListTasksUnderQuery } from "../../../src/features/evals/queries/list-tasks-under/list-tasks-under.query.ts";
import { ListTasksUnderUseCase } from "../../../src/features/evals/queries/list-tasks-under/list-tasks-under.use-case.ts";
import { aTask } from "../fakes/a-task.ts";
import { anAgentSpec } from "../fakes/an-agent-spec.ts";
import { FakeSubtasks } from "./label-fakes.ts";
import { FakeAgents } from "./report-fakes.ts";

describe("ListTasksUnderUseCase", () => {
  it("lists every level, without judges, labellers and what ran under them", () => {
    const useCase = new ListTasksUnderUseCase(
      new FakeSubtasks({
        t_1: [
          aTask({ id: "t_a" }),
          aTask({ id: "t_judge", agent: "eval-judge" }),
          aTask({ id: "t_b" }),
        ],
        t_a: [
          aTask({ id: "t_labeller", agent: "eval-labeller" }),
          aTask({ id: "t_deep" }),
        ],
        t_judge: [aTask({ id: "t_under_judge" })],
        t_labeller: [aTask({ id: "t_under_labeller" })],
      }),
      new FakeAgents([anAgentSpec()]),
    );

    const ids = useCase
      .execute(new ListTasksUnderQuery("t_1"))
      .map((t) => t.id);

    expect(ids).toEqual(["t_a", "t_deep", "t_b"]);
  });
});
