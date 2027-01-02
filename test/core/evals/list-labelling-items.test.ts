import { describe, expect, it } from "vitest";
import { IsHeldOutUseCase } from "../../../src/features/evals/queries/is-held-out/is-held-out.use-case.ts";
import { ListLabellingItemsQuery } from "../../../src/features/evals/queries/list-labelling-items/list-labelling-items.query.ts";
import { ListLabellingItemsUseCase } from "../../../src/features/evals/queries/list-labelling-items/list-labelling-items.use-case.ts";
import { aTask } from "../fakes/a-task.ts";
import { anAgentSpec } from "../fakes/an-agent-spec.ts";
import { FakeRubrics, FakeUseCase } from "./fakes.ts";
import {
  aHeldOutTask,
  aJob,
  aJudged,
  aLabel,
  clock,
  FakeChains,
  FakeJudged,
  FakeLabelJobs,
  FakeLabels,
  holdoutRuns,
} from "./label-fakes.ts";
import { FakeAgents } from "./report-fakes.ts";

const JUDGING = {
  week: "2026-02-23",
  items: 3,
  done: 1,
  failed: 0,
  finished: false,
  capped: false,
  nextAt: "2026-03-09T00:00:00.000Z",
};

function setup(
  judged: ReturnType<typeof aJudged>[],
  jobs = new FakeLabelJobs(),
  labels = new FakeLabels(),
  judging = new FakeUseCase((_query: object) => JUDGING),
) {
  const chains = new FakeChains(
    aTask({ id: "t_label", costUsd: 0.25 }),
    aHeldOutTask("t_held"),
  );
  const useCase = new ListLabellingItemsUseCase(
    labels,
    new FakeJudged(judged),
    jobs,
    new FakeRubrics(),
    { rating: () => null },
    chains,
    new IsHeldOutUseCase(chains, holdoutRuns()),
    new FakeAgents([anAgentSpec()]),
    clock,
    judging,
  );
  return (filter?: ConstructorParameters<typeof ListLabellingItemsQuery>[0]) =>
    useCase.execute(new ListLabellingItemsQuery(filter));
}

const many = (n: number) =>
  Array.from({ length: n }, (_, i) => aJudged({ taskId: `t_${i}` }));

describe("ListLabellingItemsUseCase", () => {
  it("gives the settings, today's spend from midnight UTC and the cost of each item", () => {
    const jobs = new FakeLabelJobs([aJob()]);
    jobs.spentUsd = 1.5;
    const view = setup([aJudged()], jobs)();
    expect(view.settings).toEqual(jobs.current);
    expect(view.today).toEqual({ spentUsd: 1.5, capUsd: 10 });
    expect(jobs.spendSince).toEqual(["2026-03-02T00:00:00.000Z"]);
    expect(view.items).toEqual([
      expect.objectContaining({
        taskId: "t_1",
        state: "working",
        labelTaskId: "t_label",
        costUsd: 0.25,
      }),
    ]);
  });

  it("leaves out the tasks of the judge and of labellers", () => {
    const view = setup([
      aJudged(),
      aJudged({ taskId: "t_2", agent: "eval-judge" }),
      aJudged({ taskId: "t_3", agent: "eval-labeller" }),
    ])();
    expect(view.items.map((i) => i.taskId)).toEqual(["t_1"]);
  });

  it("leaves a held-out task to the human and a rubric without a file failed", () => {
    const view = setup([
      aJudged({ taskId: "t_held" }),
      aJudged({ rubric: "gone" }),
    ])();
    expect(view.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          taskId: "t_held",
          state: "needs_human",
          reason: "held_out",
        }),
        expect.objectContaining({ rubric: "gone", state: "failed" }),
      ]),
    );
  });

  it("counts every state, whatever state and page are asked", () => {
    const list = setup(
      many(3),
      new FakeLabelJobs(),
      new FakeLabels([aLabel({ taskId: "t_0" })]),
    );
    const view = list({ state: "queued", limit: 1, offset: 1 });
    expect(view.items).toHaveLength(1);
    expect(view.counts).toMatchObject({ queued: 2, labelled: 1 });
  });

  it("pages at most 200, and gives every item for all", () => {
    const list = setup(many(210));
    expect(list().items).toHaveLength(50);
    expect(list({ limit: 500 }).items).toHaveLength(200);
    expect(list({ limit: "all" }).items).toHaveLength(210);
  });

  it("says in judging how far the weekly judging is", () => {
    expect(setup([aJudged()])().judging).toEqual(JUDGING);
  });

  it("neither asks nor gives judging for all the items, as labelling's own calls do", () => {
    const judging = new FakeUseCase((_query: object) => JUDGING);
    const list = setup(
      [aJudged()],
      new FakeLabelJobs(),
      new FakeLabels(),
      judging,
    );
    expect(list({ limit: 1 })).toHaveProperty("judging");
    expect(list({ limit: "all" })).not.toHaveProperty("judging");
    expect(judging.asked).toHaveLength(1);
  });
});
