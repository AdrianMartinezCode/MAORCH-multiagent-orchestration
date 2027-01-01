import { describe, expect, it } from "vitest";
import { HeldOutTaskError } from "../../../src/features/evals/domain/errors/held-out-task.error.ts";
import { TraceOffsetError } from "../../../src/features/evals/domain/errors/trace-offset.error.ts";
import type { TrajectoryStep } from "../../../src/features/evals/domain/model/judge.ts";
import { GetLabelItemQuery } from "../../../src/features/evals/queries/get-label-item/get-label-item.query.ts";
import { GetLabelItemUseCase } from "../../../src/features/evals/queries/get-label-item/get-label-item.use-case.ts";
import type { GetTaskLabelItemQuery } from "../../../src/features/evals/queries/get-task-label-item/get-task-label-item.query.ts";
import { IsHeldOutUseCase } from "../../../src/features/evals/queries/is-held-out/is-held-out.use-case.ts";
import { ListTasksUnderUseCase } from "../../../src/features/evals/queries/list-tasks-under/list-tasks-under.use-case.ts";
import { aTask } from "../fakes/a-task.ts";
import { anAgentSpec } from "../fakes/an-agent-spec.ts";
import { FakeUseCase } from "./fakes.ts";
import {
  aHeldOutTask,
  anItem,
  FakeChains,
  FakeSubtasks,
  holdoutRuns,
} from "./label-fakes.ts";
import { FakeAgents } from "./report-fakes.ts";

const step: TrajectoryStep = { tool: "bash", args: "ls", decision: "allow" };

function setup(kind?: "instantiated") {
  const item = new FakeUseCase<
    GetTaskLabelItemQuery,
    { item: ReturnType<typeof anItem>; labelTaskId: string }
  >(() => ({ item: anItem(), labelTaskId: "t_label" }));
  const judged = aTask({ result: "all done", state: "completed" });
  const child = aTask({ id: "t_child", state: "completed" });
  const held = aHeldOutTask("t_held");
  const judge = aTask({ id: "t_judge", agent: "eval-judge" });
  const branches: [string, string | undefined][] = [];
  const chains = new FakeChains(judged, child, held, judge);
  const agents = new FakeAgents([anAgentSpec({ ...(kind && { kind }) })]);
  const useCase = new GetLabelItemUseCase(
    item,
    new ListTasksUnderUseCase(
      new FakeSubtasks({ t_1: [child, held, judge] }),
      agents,
    ),
    chains,
    agents,
    { trajectory: () => [step, step] },
    new IsHeldOutUseCase(chains, holdoutRuns()),
    {
      branch: (agent, instance) => {
        branches.push([agent, instance]);
        return "agent/worker";
      },
    },
  );
  const read = (taskId?: string, offset?: number, trimmed?: boolean) =>
    useCase.execute(new GetLabelItemQuery("t_label", taskId, offset, trimmed));
  return { read, branches, thread: judged.thread };
}

describe("GetLabelItemUseCase", () => {
  it("gives the first page of the item with its rubric, descendants and branch", () => {
    const s = setup();
    expect(JSON.parse(s.read())).toMatchObject({
      taskId: "t_1",
      input: "do it",
      result: "all done",
      totalSteps: 2,
      steps: [
        { step: 0, tool: "bash" },
        { step: 1, tool: "bash" },
      ],
      rubric: anItem().rubric,
      descendants: [
        { id: "t_child", agent: "worker", state: "completed" },
        { id: "t_held", agent: "worker", state: "working" },
      ],
      branch: "agent/worker",
    });
    expect(s.branches).toEqual([["worker", undefined]]);
  });

  it("names the instance's branch for an instantiated agent", () => {
    const s = setup("instantiated");
    s.read();
    expect(s.branches).toEqual([["worker", s.thread]]);
  });

  it("reads the trace of a task under the item, without the item's parts", () => {
    const text = JSON.parse(setup().read("t_child"));
    expect(text).toMatchObject({ taskId: "t_child" });
    expect(text).not.toHaveProperty("rubric");
  });

  it("reads the steps from an offset", () => {
    const text = JSON.parse(setup().read(undefined, 1));
    expect(text).toMatchObject({ offset: 1, steps: [{ step: 1 }] });
    expect(text).not.toHaveProperty("rubric");
  });

  it("gives only the short item when trimmed", () => {
    const text = JSON.parse(setup().read(undefined, undefined, true));
    expect(text).toMatchObject({ taskId: "t_1", result: "all done" });
    expect(text).not.toHaveProperty("descendants");
  });

  it("refuses a task that is not under the item", () => {
    for (const id of ["t_zz", "t_judge"]) {
      expect(() => setup().read(id)).toThrow(
        `task ${id} is not the item's task or one under it`,
      );
    }
  });

  it("refuses a held-out task under the item", () => {
    expect(() => setup().read("t_held")).toThrow(HeldOutTaskError);
  });

  it("refuses an offset past the end", () => {
    expect(() => setup().read(undefined, 2)).toThrow(TraceOffsetError);
  });
});
